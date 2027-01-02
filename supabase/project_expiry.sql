-- Re-run this file to enable waitlists. Existing roles default to zero waitlist spots.
begin;
create or replace function biglittle.fill_open_spots(apps jsonb, seats int, wait_limit int)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  vacancies int;
  queued int;
  next_index int;
begin
  select seats - count(*) filter (where a->>'status'='Accepted'),
         count(*) filter (where a->>'status'='Waitlisted')
    into vacancies, queued from jsonb_array_elements(apps) a;
  if vacancies < 0 then raise exception 'Too few team spots'; end if;
  if queued > vacancies + wait_limit then raise exception 'Too few waitlist spots'; end if;
  if vacancies=0 or queued=0 then return apps; end if;
  for next_index in
    select ordinality-1 from jsonb_array_elements(apps) with ordinality a
    where a.value->>'status'='Waitlisted'
    order by (a.value->>'waitOrder')::bigint limit vacancies
  loop
    apps := jsonb_set(apps,array[next_index::text,'status'],'"Accepted"');
  end loop;
  return apps;
end
$$;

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
 host_time timestamp;
 local_today date;
 ending timestamptz;
 minutes int;
 notice text;
 today date := (statement_timestamp() at time zone 'UTC')::date;
 posted date;
 expiry date;
 previous_expiry date;
 wait_limit int;
 seats int;
 occupied int;
 queued int;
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
     if jsonb_typeof(data->'ownerRole') is distinct from 'string'
        or (data->>'ownerRole') !~ '[^[:space:]]' or length(data->>'ownerRole')>80
        then raise exception 'Your project role is required (up to 80 characters)'; end if;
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
       wait_limit := coalesce((role_data->>'waitlist')::int,(previous->>'waitlist')::int,0);
       if wait_limit not between 0 and 999 then raise exception 'Invalid waitlist size'; end if;
       seats := (role_data->>'capacity')::int - coalesce((previous->>'filled')::int,0);
       applications := biglittle.fill_open_spots(coalesce(previous->'applications','[]'),seats,wait_limit);
       openings := openings || jsonb_build_object('title',role_data->>'title','experience',role_data->>'experience','capacity',(role_data->>'capacity')::int,
          'filled',coalesce(previous->'filled','0'),'waitlist',wait_limit,'applications',applications);
     end loop;
     if exists(select 1 from jsonb_array_elements(item.pitch->'openings') with ordinality o where
       (o.ordinality-1)<>all(array_remove(used,null)) and ((o.value->>'filled')::int>0 or jsonb_array_length(o.value->'applications')>0))
       then raise exception 'Role in use'; end if;
     posted := coalesce((item.pitch->>'postedOn')::date,today);
     previous_expiry := (item.pitch->>'expiresOn')::date;
     expiry := previous_expiry;
     if data ? 'expiresOn' then
       if coalesce(data->>'expiresOn','') <> '' and data->>'expiresOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
         raise exception 'Invalid expiry date';
       end if;
       expiry := nullif(data->>'expiresOn','')::date;
     end if;
     if previous_expiry < today and expiry is distinct from previous_expiry then
       raise exception 'Project has expired';
     end if;
     if expiry is distinct from previous_expiry and (expiry < today or expiry > posted+90) then
       raise exception 'Choose an expiry date within 90 days of posting';
     end if;
     item.pitch := jsonb_build_object('ownerRole',trim(data->>'ownerRole'),'postedOn',posted,'expiresOn',expiry,'allowResume',coalesce((data->>'allowResume')::boolean,false),'title',data->>'title','description',data->>'description','tags',data->'tags','openings',openings);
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
   seats := (role_data->>'capacity')::int - coalesce((role_data->>'filled')::int,0);
   wait_limit := coalesce((role_data->>'waitlist')::int,0);
   select count(*) filter (where a->>'status'='Accepted'),
          count(*) filter (where a->>'status'='Waitlisted')
     into occupied,queued from jsonb_array_elements(applications) a;
   if action='apply' then
     if occupied>=seats and queued>=wait_limit then raise exception 'Role and waitlist full'; end if;
     if occupied>=seats and (data->>'waitlist') is distinct from 'true' then raise exception 'Apply for the waitlist'; end if;
     if item.owner=me or coalesce(trim(data->>'message'),'')='' or exists(select 1 from jsonb_array_elements(applications) a where (a.value->>'member')::int=me) then raise exception 'Invalid application'; end if;
     if (select count(*) from regexp_matches(data->>'message','\S+','g')) not between 1 and 200 then raise exception 'Use 1 to 200 words'; end if;
     if data->>'resume' is not null then
       if not coalesce((item.pitch->>'allowResume')::boolean,false) or length(data->>'resume')>6990508 then raise exception 'Invalid attachment'; end if;
       bytes:=decode(data->>'resume','base64');
       if substring(bytes from 1 for 5)<>convert_to('%PDF-','UTF8') or length(bytes)>5242880 then raise exception 'Use a PDF up to 5 MB'; end if;
       insert into biglittle.application_files(owner_id,applicant,pdf) values(item.owner,me,bytes) returning id into file_id;
     end if;
     applications := applications || jsonb_build_object('resume',file_id,'member',me,'status','Pending','message',data->>'message','waitlistRequest',occupied>=seats);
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
       meeting:=jsonb_build_object('duration',minutes,'slots',data->'slots','location',data->>'location','mode',data->>'mode');
       if data ? 'weekly' then
         -- Monday 00:00 = 0, Sunday 23:30 = 335, in the interviewer's zone.
         if jsonb_typeof(data->'weekly') is distinct from 'array' or data->'slots'<>'[]'::jsonb
            or not exists(select 1 from pg_catalog.pg_timezone_names where name=data->>'zone')
            then raise exception 'Invalid weekly availability'; end if;
         if jsonb_array_length(data->'weekly') not between 1 and 336 or exists(
           select 1 from jsonb_array_elements(data->'weekly') s
           where jsonb_typeof(s)<>'number' or s::text !~ '^[0-9]{1,3}$' or s::text::int>335
         ) then raise exception 'Choose valid half-hour starts'; end if;
         meeting:=meeting || jsonb_build_object('weekly',data->'weekly','zone',data->>'zone');
       elsif jsonb_array_length(data->'slots') not between 1 and 500 or exists(select 1 from jsonb_array_elements_text(data->'slots') s where s is null or not isfinite(s::timestamptz) or s::timestamptz<=now()) then
         raise exception 'Choose future times';
       end if;
     else
       chosen:=(data->>'slot')::timestamptz;
       if me is distinct from target or meeting is null or meeting ? 'chosen' or chosen is null
          or not isfinite(chosen) or chosen<=now() then raise exception 'Time unavailable'; end if;
       if meeting ? 'weekly' then
         if not exists(select 1 from pg_catalog.pg_timezone_names where name=data->>'viewerZone')
           then raise exception 'Invalid viewer time zone'; end if;
         local_today:=(now() at time zone (data->>'viewerZone'))::date;
         host_time:=chosen at time zone (meeting->>'zone');
         if (chosen at time zone (data->>'viewerZone'))::date>=local_today+7
            or extract(second from host_time)<>0 or extract(minute from host_time) not in (0,30)
            or not ((meeting->'weekly') @> jsonb_build_array(
              (extract(isodow from host_time)::int-1)*48+extract(hour from host_time)::int*2+extract(minute from host_time)::int/30
            )) then raise exception 'Time unavailable'; end if;
       elsif ((meeting->'slots') ? (data->>'slot')) is not true then
         raise exception 'Time unavailable';
       end if;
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
     if item.owner<>me or coalesce(data->>'status','') not in ('Accepted','Waitlisted','Declined') then raise exception 'Invalid decision'; end if;
     select ordinality-1 into position from jsonb_array_elements(applications) with ordinality a where (a.value->>'member')::int=target and a.value->>'status'='Pending';
     if not found then raise exception 'Application changed'; end if;
     if data->>'status'='Accepted' and occupied>=seats then raise exception 'Team full'; end if;
     if data->>'status'='Waitlisted' then
       if occupied<seats or queued>=wait_limit then raise exception 'Waitlist unavailable'; end if;
       -- The locked project version increases with every decision, even for simultaneous requests.
       applications := jsonb_set(applications,array[position::text,'waitOrder'],to_jsonb(item.version));
     end if;
     applications := jsonb_set(applications,array[position::text,'status'],data->'status');
   elsif action in ('removeMember','leaveRole') then
     if action='removeMember' and item.owner<>me then raise exception 'Owner required'; end if;
     if action='leaveRole' then target:=me; end if;
     select ordinality-1 into position from jsonb_array_elements(applications) with ordinality a
       where (a.value->>'member')::int=target and a.value->>'status' in ('Accepted','Waitlisted');
     if not found then raise exception 'Membership changed'; end if;
     applications := jsonb_set(applications,array[position::text,'status'],
       to_jsonb(case when action='leaveRole' then 'Left' else 'Removed' end));
     applications := biglittle.fill_open_spots(applications,seats,wait_limit);
   else raise exception 'Unknown action';
   end if;
   update biglittle.projects set pitch=jsonb_set(pitch,array['openings',idx::text,'applications'],applications),version=version+1 where id=pid;
 end if;
 return 'true'::jsonb;
end
$function$
;
commit;
