-- Applied on top of the BigLittle people and authentication schema.
-- Deploy biglittle-embed with JWT verification enabled. Configure one row in
-- biglittle.embedding_config with the function URL and the project's public
-- legacy anon JWT. Keep the service-role key inside the Edge runtime.
-- Backfill existing members one at a time with biglittle.enqueue_embedding(id).
create extension if not exists vector with schema extensions;
create extension if not exists pg_net with schema extensions;

create table biglittle.embedding_config (
  endpoint text primary key,
  anon_key text not null
);
revoke all on biglittle.embedding_config from public,anon,authenticated;

create table biglittle.embeddings (
  member int primary key references public.people(id) on delete cascade,
  job uuid unique,
  queued_at timestamptz,
  request_id bigint,
  focus extensions.vector(384),
  need extensions.vector(384),
  offer extensions.vector(384)
);
revoke all on biglittle.embeddings from public,anon,authenticated;

create function biglittle.embedding_text(profile jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'focus',trim(concat_ws(' ',left(profile->>'interests',300),left(profile->>'skills',250),left(profile->>'bio',700))),
    'need',trim(left(profile->>'need',700)),
    'offer',trim(concat_ws(' ',left(profile->>'offer',700),left(profile->>'skills',250)))
  )
$$;

create function biglittle.enqueue_embedding(person int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  ticket uuid := gen_random_uuid();
  task bigint;
begin
  insert into biglittle.embeddings(member,job,queued_at)
  values(person,ticket,now())
  on conflict(member) do update set job=ticket,queued_at=now(),
    focus=null,need=null,offer=null,request_id=null;

  -- Postgres sends the job after commit. Only a ticket travels over the queue.
  select net.http_post(
    url:=endpoint, headers:=jsonb_build_object('Authorization','Bearer '||anon_key,
      'Content-Type','application/json'),
    body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=45000
  ) into task from biglittle.embedding_config;
  update biglittle.embeddings set request_id=task where member=person;
end
$$;
revoke all on function biglittle.enqueue_embedding(int) from public,anon,authenticated;

create function public.biglittle_embedding_input(ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select biglittle.embedding_text(p.profile)
  from biglittle.embeddings e join public.people p on p.id=e.member
  where e.job=ticket and e.queued_at>now()-interval '5 minutes'
$$;
create function public.biglittle_embedding_save(ticket uuid,focus_vector text,need_vector text,offer_vector text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update biglittle.embeddings set job=null,focus=focus_vector::extensions.vector,
    need=need_vector::extensions.vector,offer=offer_vector::extensions.vector
  where job=ticket and queued_at>now()-interval '5 minutes';
  return found;
end
$$;
revoke all on function public.biglittle_embedding_input(uuid), public.biglittle_embedding_save(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.biglittle_embedding_input(uuid), public.biglittle_embedding_save(uuid,text,text,text) to service_role;

create function biglittle.update_embedding()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' or biglittle.embedding_text(old.profile) is distinct from biglittle.embedding_text(new.profile) then
    perform biglittle.enqueue_embedding(new.id);
  end if;
  return new;
end
$$;
create trigger profile_embedding after insert or update of profile on public.people
for each row execute function biglittle.update_embedding();

-- The caller only receives similarities to their own profile.
create function public.biglittle_match_signals()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me int;
  person int;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then return null; end if;

  -- Retry failed inference for the viewer first, then recover one stale job per visit.
  for person in select member from biglittle.embeddings e
    where job is not null and (
      queued_at<now()-interval '5 minutes'
      or (member=me and queued_at<now()-interval '6 seconds' and exists (
        select 1 from net._http_response r where r.id=e.request_id
          and (r.status_code>=500 or r.error_msg is not null)
      ))
    )
    order by (member=me) desc,queued_at limit 1 for update skip locked
  loop
    perform biglittle.enqueue_embedding(person);
  end loop;

  return (
    select jsonb_build_object(
      'viewer',me,
      'pending',bool_or(mine.job is not null or peer.job is not null),
      'scores',jsonb_object_agg(peer.member,jsonb_build_object(
        'focus',1-(mine.focus operator(extensions.<=>) peer.focus),
        'receive',1-(mine.need operator(extensions.<=>) peer.offer),
        'give',1-(mine.offer operator(extensions.<=>) peer.need)
      ))
    )
    from biglittle.embeddings mine join biglittle.embeddings peer on mine.member<>peer.member
    where mine.member=me
  );
end
$$;
revoke all on function public.biglittle_match_signals() from public,anon;
grant execute on function public.biglittle_match_signals() to authenticated;
