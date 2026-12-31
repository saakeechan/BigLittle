-- Run after skills_only.sql. Keep existing vectors and queued tickets.
alter table biglittle.embeddings rename column offer to skills;
drop function public.biglittle_embedding_save(uuid,text,text,text);

CREATE OR REPLACE FUNCTION public.biglittle_embedding_input(ticket uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select biglittle.embedding_text(p.profile)
 from biglittle.embeddings e join public.people p on p.id=e.member
 where e.job=ticket and e.queued_at>now()-interval '5 minutes'
 union all
 select jsonb_build_object('focus',tag,'need','','skills','') from biglittle.tag_vectors
 where job=ticket and queued_at>now()-interval '5 minutes'
$function$;

CREATE OR REPLACE FUNCTION public.biglittle_embedding_save(ticket uuid, focus_vector text, need_vector text, skills_vector text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update biglittle.tag_vectors set job=null,embedding=focus_vector::extensions.vector
 where job=ticket and queued_at>now()-interval '5 minutes';
 if found then return true; end if;
 update biglittle.embeddings set job=null,focus=focus_vector::extensions.vector,
   need=need_vector::extensions.vector,skills=skills_vector::extensions.vector
 where job=ticket and queued_at>now()-interval '5 minutes';
 return found;
end $function$;

CREATE OR REPLACE FUNCTION public.biglittle_match_signals()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'receive',1-(mine.need operator(extensions.<=>) peer.skills),
        'give',1-(mine.skills operator(extensions.<=>) peer.need)
      ))
    )
    from biglittle.embeddings mine join biglittle.embeddings peer on mine.member<>peer.member
    join public.people my_person on my_person.id=mine.member
    join public.people other_person on other_person.id=peer.member
    where mine.member=me
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.biglittle_project_signals()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with me as (
   select p.id,e.focus,e.skills from public.people p join biglittle.embeddings e on e.member=p.id
   where p.user_id=auth.uid()
 ), parts as (
   select p.id,p.version,r.role_index,r.title,r.duties,r.description
   from biglittle.projects p cross join lateral biglittle.project_parts(p.pitch) r
   where coalesce((p.pitch->>'expiresOn')::date,'infinity'::date)>=(now() at time zone 'UTC')::date
 ), scores as (
   select parts.id,parts.version,role_index,field,
     greatest(1-(me.focus operator(extensions.<=>) v.embedding),
              1-(me.skills operator(extensions.<=>) v.embedding)) score,
     v.embedding is null and value<>'' as pending
   from parts cross join me
   cross join lateral (values ('title',title),('duties',duties),('description',description)) f(field,value)
   left join biglittle.tag_vectors v on v.tag=f.value
 )
 select jsonb_build_object('viewer',(select id from me),'pending',bool_or(pending),
   'roles',jsonb_object_agg(id||':'||version||':'||role_index,signals))
 from (select id,version,role_index,jsonb_object_agg(field,score) signals,bool_or(pending) pending
       from scores group by id,version,role_index) grouped
$function$;

CREATE OR REPLACE FUNCTION biglittle.embedding_text(profile jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'focus',trim(concat_ws(' ',left(profile->>'interests',300),left(profile->>'skills',250),left(profile->>'bio',700))),
    'need',trim(left(profile->>'need',700)),
    'skills',trim(left(profile->>'skills',250))
  )
$function$;

CREATE OR REPLACE FUNCTION biglittle.enqueue_embedding(person integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ticket uuid := gen_random_uuid();
  task bigint;
begin
  insert into biglittle.embeddings(member,job,queued_at)
  values(person,ticket,now())
  on conflict(member) do update set job=ticket,queued_at=now(),
    focus=null,need=null,skills=null,request_id=null;

  -- Postgres sends the job after commit. Only a ticket travels over the queue.
  select net.http_post(
    url:=endpoint, headers:=jsonb_build_object('Authorization','Bearer '||anon_key,
      'Content-Type','application/json'),
    body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=45000
  ) into task from biglittle.embedding_config;
  update biglittle.embeddings set request_id=task where member=person;
end
$function$;

revoke all on function public.biglittle_embedding_save(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.biglittle_embedding_save(uuid,text,text,text) to service_role;
