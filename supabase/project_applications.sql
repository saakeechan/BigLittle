create table biglittle.application_files(id uuid primary key default gen_random_uuid(), owner_id int not null, applicant int not null, pdf bytea not null);
create table biglittle.interview_bookings(id uuid primary key default gen_random_uuid(), host int not null, guest int not null, starts timestamptz not null, ends timestamptz not null);
create table biglittle.interview_mail(id uuid primary key default gen_random_uuid(), recipient text not null, body text not null, request_id bigint, attempted timestamptz, delivered timestamptz);
revoke all on biglittle.application_files,biglittle.interview_bookings,biglittle.interview_mail from public,anon,authenticated;
create function public.biglittle_resume(file_id uuid) returns text language sql stable security definer set search_path='' as $$
select encode(f.pdf,'base64') from biglittle.application_files f join public.people p on p.id in (f.owner_id,f.applicant) where p.user_id=auth.uid() and f.id=file_id
$$;
revoke all on function public.biglittle_resume(uuid) from public,anon;
grant execute on function public.biglittle_resume(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.biglittle_write(action text, data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me integer;
 pid integer := (data->>'id')::integer;
 idx integer := (data->>'index')::integer;
 target integer := (data->>'member')::integer;
 item biglittle.projects;
 role_data jsonb;
 applications jsonb;
 openings jsonb := '[]';
 previous jsonb;
 used integer[] := '{}';
 position integer;
 file_id uuid;
 bytes bytea;
 meeting jsonb;
 chosen timestamptz;
 ending timestamptz;
 minutes int;
 notice text;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select id into me from public.people where user_id=auth.uid() for update;
 if action='profile' then
   if jsonb_typeof(data->'roles') is distinct from 'array' or jsonb_typeof(data->'skills') is distinct from 'string'
      or jsonb_typeof(data->'name') is distinct from 'string' or length(data::text)>30000
      or exists(select 1 from jsonb_each(data) e where e.key<>'roles' and jsonb_typeof(e.value)<>'string')
      then raise exception 'Invalid profile'; end if;
   if me is null then
     insert into public.people(user_id,name,profile) values(auth.uid(),data->>'name',data) returning id into me;
     insert into biglittle.activity(member) values(me);
   else
     update public.people set profile=data,name=data->>'name' where id=me;
   end if;
   return to_jsonb(me);
 end if;
 if me is null then raise exception 'Create a profile first'; end if;
 if action='save' then
   if data->>'key' !~ '^[mp][0-9]+$' then raise exception 'Invalid item'; end if;
   update biglittle.activity set saved=case when (data->>'saved')::boolean then
     (saved-(data->>'key')) || jsonb_build_array(data->>'key') else saved-(data->>'key') end where member=me;
 elsif action='connection' then
   if coalesce(data->>'status','') not in ('Accepted','Declined') then raise exception 'Invalid decision'; end if;
   update biglittle.activity set messages=jsonb_set(messages,array[me::text,'status'],data->'status')
   where member=target and messages ? me::text and messages->me::text->>'status' is null;
   if not found then raise exception 'Request changed'; end if;
 elsif action='send' then
   perform pg_advisory_xact_lock(least(me,target),greatest(me,target));
   if exists(select 1 from biglittle.activity where (member=me and messages ? target::text) or (member=target and messages ? me::text)) then raise exception 'Request already exists'; end if;
   if target=me or not exists(select 1 from public.people where id=target) or coalesce(trim(data->>'message'),'')='' then raise exception 'Invalid request'; end if;
   update biglittle.activity set messages=messages || jsonb_build_object(target::text,jsonb_build_object('topic','Mentorship or collaboration','message',data->>'message')) where member=me;
 elsif action='withdraw' then
   update biglittle.activity set messages=messages-target::text where member=me and messages->target::text->>'status' is null;
 else
   if pid is not null then
     select * into item from biglittle.projects where id=pid for update;
     if not found or item.version is distinct from (data->>'version')::int then raise exception 'Project changed'; end if;
   end if;
   if action='pitch' then
     if pid is not null and item.owner<>me then raise exception 'Owner required'; end if;
     if coalesce(trim(data->>'title'),'')='' or coalesce(trim(data->>'description'),'')='' or jsonb_typeof(data->'tags') is distinct from 'array'
       or jsonb_typeof(data->'openings') is distinct from 'array' or jsonb_array_length(data->'openings')=0 then raise exception 'Invalid pitch'; end if;
     for role_data in select value from jsonb_array_elements(data->'openings') loop
       position := (role_data->>'original')::int;
       previous := item.pitch->'openings'->position;
       if position is not null and (position<0 or previous is null or position=any(used)) then raise exception 'Invalid role'; end if;
       used := array_append(used,position);
       if coalesce(trim(role_data->>'title'),'')='' or coalesce((role_data->>'capacity')::int,0) not between 1 and 999
          or (role_data->>'capacity')::int < coalesce((previous->>'filled')::int,0) + (select count(*) from jsonb_array_elements(previous->'applications') a where a.value->>'status'='Accepted')
          then raise exception 'Invalid role'; end if;
       openings := openings || jsonb_build_object('title',role_data->>'title','experience',role_data->>'experience','capacity',(role_data->>'capacity')::int,
          'filled',coalesce(previous->'filled','0'),'applications',coalesce(previous->'applications','[]'));
     end loop;
     if exists(select 1 from jsonb_array_elements(item.pitch->'openings') with ordinality o where
       (o.ordinality-1)<>all(array_remove(used,null)) and ((o.value->>'filled')::int>0 or jsonb_array_length(o.value->'applications')>0))
       then raise exception 'Role in use'; end if;
     item.pitch := jsonb_build_object('allowResume',coalesce((data->>'allowResume')::boolean,false),'title',data->>'title','description',data->>'description','tags',data->'tags','openings',openings);
     if pid is null then
       insert into biglittle.projects(owner,pitch) values(me,item.pitch) returning id into pid;
     else
       update biglittle.projects set pitch=item.pitch,version=version+1 where id=pid;
     end if;
     update public.people set profile=jsonb_set(profile,'{roles}',profile->'roles' || '"Collaborate"'::jsonb)
       where id=me and not (profile->'roles' ? 'Collaborate');
     return to_jsonb(pid);
   end if;
   role_data := item.pitch->'openings'->idx;
   if role_data is null or idx<0 then raise exception 'Unknown role'; end if;
   applications := role_data->'applications';
   if action='apply' or (action='decide' and data->>'status'='Accepted') then
     if (role_data->>'filled')::int + (select count(*) from jsonb_array_elements(applications) a where a.value->>'status'='Accepted') >= (role_data->>'capacity')::int then raise exception 'Role full'; end if;
   end if;
   if action='apply' then
     if item.owner=me or coalesce(trim(data->>'message'),'')='' or exists(select 1 from jsonb_array_elements(applications) a where (a.value->>'member')::int=me) then raise exception 'Invalid application'; end if;
     if (select count(*) from regexp_matches(data->>'message','\S+','g')) not between 1 and 200 then raise exception 'Use 1 to 200 words'; end if;
     if data->>'resume' is not null then
       if not coalesce((item.pitch->>'allowResume')::boolean,false) or length(data->>'resume')>6990508 then raise exception 'Invalid attachment'; end if;
       bytes:=decode(data->>'resume','base64');
       if substring(bytes from 1 for 5)<>convert_to('%PDF-','UTF8') or length(bytes)>5242880 then raise exception 'Use a PDF up to 5 MB'; end if;
       insert into biglittle.application_files(owner_id,applicant,pdf) values(item.owner,me,bytes) returning id into file_id;
     end if;
     applications := applications || jsonb_build_object('resume',file_id,'member',me,'status','Pending','message',data->>'message');
   elsif action in ('invite','book') then
     select ordinality-1 into position from jsonb_array_elements(applications) with ordinality a
       where (a.value->>'member')::int=target and a.value->>'status'='Pending';
     if not found then raise exception 'Application changed'; end if;
     meeting:=applications->position->'interview';
     if action='invite' then
       if me<>item.owner or meeting ? 'chosen' then raise exception 'Cannot invite'; end if;
       minutes:=(data->>'duration')::int;
       if coalesce(minutes,0) not between 5 and 240 or coalesce(data->>'mode','') not in ('Online','In person')
         or coalesce(length(trim(data->>'location')),0) not between 1 and 500 or jsonb_typeof(data->'slots') is distinct from 'array'
         then raise exception 'Invalid meeting details'; end if;
       if jsonb_array_length(data->'slots') not between 1 and 500 or exists(select 1 from jsonb_array_elements_text(data->'slots') s where s is null or not isfinite(s::timestamptz) or s::timestamptz<=now()) then raise exception 'Choose future times'; end if;
       meeting:=jsonb_build_object('duration',minutes,'slots',data->'slots','location',data->>'location','mode',data->>'mode');
     else
       chosen:=(data->>'slot')::timestamptz;
       if me is distinct from target or meeting is null or meeting ? 'chosen' or chosen is null or chosen<=now() or not ((meeting->'slots') ? (data->>'slot')) then raise exception 'Time unavailable'; end if;
       ending:=chosen+make_interval(mins=>(meeting->>'duration')::int);
       perform pg_advisory_xact_lock(927345610);
       if exists(select 1 from biglittle.interview_bookings where (host in (me,item.owner) or guest in (me,item.owner)) and starts<ending and ends>chosen) then raise exception 'Time already booked. Choose another time.'; end if;
       insert into biglittle.interview_bookings(host,guest,starts,ends) values(item.owner,me,chosen,ending);
       meeting:=meeting || jsonb_build_object('chosen',chosen);
       notice:=format(E'Interview scheduled for %s — %s\nHost: %s\nApplicant: %s\n%s UTC (%s minutes)\n%s: %s',item.pitch->>'title',role_data->>'title',(select name from public.people where id=item.owner),(select name from public.people where id=me),to_char(chosen at time zone 'UTC','YYYY-MM-DD HH24:MI'),meeting->>'duration',meeting->>'mode',meeting->>'location');
       insert into biglittle.interview_mail(recipient,body) select u.email,notice from auth.users u join public.people p on p.user_id=u.id where p.id in (item.owner,me);
     end if;
     applications:=jsonb_set(applications,array[position::text,'interview'],meeting);
   elsif action='decide' then
     if item.owner<>me or coalesce(data->>'status','') not in ('Accepted','Declined') then raise exception 'Invalid decision'; end if;
     select ordinality-1 into position from jsonb_array_elements(applications) with ordinality a where (a.value->>'member')::int=target and a.value->>'status'='Pending';
     if not found then raise exception 'Application changed'; end if;
     applications := jsonb_set(applications,array[position::text,'status'],data->'status');
   else raise exception 'Unknown action';
   end if;
   update biglittle.projects set pitch=jsonb_set(pitch,array['openings',idx::text,'applications'],applications),version=version+1 where id=pid;
 end if;
 return 'true'::jsonb;
end
$function$
;
CREATE OR REPLACE FUNCTION public.biglittle_load()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with me as (select id from public.people where user_id=auth.uid())
 select jsonb_build_object(
 'viewer',(select id from me),
 'people',(select jsonb_agg(profile || jsonb_build_object('id',id,'photo',encode(photo_jpeg,'base64'),'initials',initials) order by id) from public.people),
 'projects',(select jsonb_object_agg(p.id,p.pitch || jsonb_build_object('id',p.id,'owner',p.owner,'version',p.version,'openings',
   (select jsonb_agg(o.value || jsonb_build_object('applications',
     (select coalesce(jsonb_agg((case when p.owner=me.id or (a.value->>'member')::int=me.id then a.value else a.value-'resume'-'interview' end) || jsonb_build_object('message',case when p.owner=me.id or (a.value->>'member')::int=me.id then a.value->>'message' end)), '[]')
      from jsonb_array_elements(o.value->'applications') a)) order by o.ordinality)
    from jsonb_array_elements(p.pitch->'openings') with ordinality o)))
    from biglittle.projects p cross join me),
 'saved',coalesce((select saved from biglittle.activity where member=(select id from me)),'[]'),
 'messages',coalesce((select messages from biglittle.activity where member=(select id from me)),'{}'),
 'incoming',coalesce((select jsonb_object_agg(member,messages->(select id::text from me)) from biglittle.activity where messages ? (select id::text from me)),'{}'))
 where auth.uid() is not null
$function$
;
create or replace function public.biglittle_inbox_count() returns int
language sql stable security definer set search_path='' as $$
 with me as (select id from public.people where user_id=auth.uid())
 select (select count(*) from biglittle.activity a,me where messages ? me.id::text and messages->me.id::text->>'status' is null)
 + (select count(*) from biglittle.projects p,me,jsonb_array_elements(p.pitch->'openings') o,jsonb_array_elements(o->'applications') a
 where a->>'status'='Pending' and (p.owner=me.id or ((a->>'member')::int=me.id and a ? 'interview' and not ((a->'interview') ? 'chosen'))))
$$;
revoke all on function public.biglittle_inbox_count() from public,anon;
grant execute on function public.biglittle_inbox_count() to authenticated;

