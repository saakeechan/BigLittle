create table biglittle.tag_vectors (
 tag text primary key, embedding extensions.vector(384), job uuid unique, queued_at timestamptz
);
revoke all on biglittle.tag_vectors from public,anon,authenticated;

create function biglittle.tags(value text) returns setof text language sql immutable set search_path='' as $$
 select distinct normalized from (
   select trim(lower(regexp_replace(part,'\s+',' ','g'))) normalized
   from unnest(string_to_array(value,',')) part
 ) t where length(normalized) between 1 and 120
$$;

create function biglittle.collect_tags() returns trigger language plpgsql set search_path='' security definer as $$
begin
 insert into biglittle.tag_vectors(tag)
 select tag from biglittle.tags(concat_ws(',',new.profile->>'skills',new.profile->>'interests')) tag
 order by tag limit 40 on conflict do nothing;
 return new;
end $$;
create trigger collect_tags after insert or update of profile on public.people
 for each row execute function biglittle.collect_tags();

insert into biglittle.tag_vectors(tag)
 select distinct tag from public.people p cross join lateral
 biglittle.tags(concat_ws(',',p.profile->>'skills',p.profile->>'interests')) tag on conflict do nothing;

-- Reuse the existing authenticated inference worker, with a single tag as focus.
create or replace function public.biglittle_embedding_input(ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
 select biglittle.embedding_text(p.profile)
 from biglittle.embeddings e join public.people p on p.id=e.member
 where e.job=ticket and e.queued_at>now()-interval '5 minutes'
 union all
 select jsonb_build_object('focus',tag,'need','','offer','') from biglittle.tag_vectors
 where job=ticket and queued_at>now()-interval '5 minutes'
$$;
create or replace function public.biglittle_embedding_save(ticket uuid,focus_vector text,need_vector text,offer_vector text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 update biglittle.tag_vectors set job=null,embedding=focus_vector::extensions.vector
 where job=ticket and queued_at>now()-interval '5 minutes';
 if found then return true; end if;
 update biglittle.embeddings set job=null,focus=focus_vector::extensions.vector,
   need=need_vector::extensions.vector,offer=offer_vector::extensions.vector
 where job=ticket and queued_at>now()-interval '5 minutes';
 return found;
end $$;

create function biglittle.embed_tags() returns void language plpgsql security definer set search_path='' as $$
declare
 ticket uuid;
 config biglittle.embedding_config%rowtype;
begin
 select * into config from biglittle.embedding_config
 where endpoint='https://hkulrhdssjagadrvsxxk.supabase.co/functions/v1/biglittle-embed';
 if not found then return; end if;
 for ticket in
   update biglittle.tag_vectors set job=gen_random_uuid(),queued_at=now()
   where tag in (select tag from biglittle.tag_vectors where embedding is null
      and (queued_at is null or queued_at<now()-interval '5 minutes')
      order by queued_at nulls first,tag limit 12 for update skip locked)
   returning job
 loop
   perform net.http_post(url:=config.endpoint,headers:=jsonb_build_object('Authorization','Bearer '||config.anon_key,
     'Content-Type','application/json'),body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=45000);
 end loop;
end $$;
revoke all on function biglittle.embed_tags(),biglittle.collect_tags() from public,anon,authenticated;
select cron.schedule('biglittle-tag-embeddings','* * * * *','select biglittle.embed_tags()');

create function biglittle.tag_score(interests text,skills text) returns float language sql stable set search_path='' as $$
 select max(case when i.tag=s.tag then 1::float else 1-(i.embedding operator(extensions.<=>) s.embedding) end)
 from biglittle.tag_vectors i cross join biglittle.tag_vectors s
 where i.tag in (select biglittle.tags(interests)) and s.tag in (select biglittle.tags(skills))
$$;
create or replace function public.biglittle_match_signals()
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
        'tagGive',biglittle.tag_score(other_person.profile->>'interests',my_person.profile->>'skills'),
        'tagReceive',biglittle.tag_score(my_person.profile->>'interests',other_person.profile->>'skills'),
        'focus',1-(mine.focus operator(extensions.<=>) peer.focus),
        'receive',1-(mine.need operator(extensions.<=>) peer.offer),
        'give',1-(mine.offer operator(extensions.<=>) peer.need)
      ))
    )
    from biglittle.embeddings mine join biglittle.embeddings peer on mine.member<>peer.member
    join public.people my_person on my_person.id=mine.member
    join public.people other_person on other_person.id=peer.member
    where mine.member=me
  );
end
$$;
revoke all on function public.biglittle_match_signals() from public,anon;
grant execute on function public.biglittle_match_signals() to authenticated;
