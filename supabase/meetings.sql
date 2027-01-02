-- Run after chat.sql, study_groups.sql and project_applications.sql.
begin;
create table if not exists biglittle.meetings (
  id uuid primary key default gen_random_uuid(),
  host integer not null references public.people(id) on delete cascade,
  token uuid not null,
  project integer references biglittle.projects(id) on delete cascade,
  guests integer[] not null,
  accepted integer[] not null default '{}',
  declined integer[] not null default '{}',
  offer bytea not null,
  chosen timestamptz,
  last_message bigint,
  unique(host,token)
);
create unique index if not exists meeting_message on biglittle.meetings ((project is not null),last_message);
alter table biglittle.meetings enable row level security;
revoke all on biglittle.meetings from public,anon,authenticated;

create or replace function biglittle.validate_offer(data jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  minutes integer := (data->>'duration')::integer;
  details jsonb;
begin
  if minutes is null or minutes not between 5 and 240
    or coalesce(data->>'mode','') not in ('Online','In person')
    or coalesce(length(trim(data->>'location')),0) not between 1 and 500
    or jsonb_typeof(data->'slots') is distinct from 'array' then
    raise exception 'Check the meeting length, type and location.';
  end if;
  details:=jsonb_build_object('duration',minutes,'mode',data->>'mode','location',trim(data->>'location'),'slots',data->'slots');
  if data ? 'weekly' then
    if data->'slots'<>'[]' or jsonb_typeof(data->'weekly') is distinct from 'array'
      or jsonb_array_length(data->'weekly') not between 1 and 336
      or exists(select from jsonb_array_elements(data->'weekly') v where v::text !~ '^[0-9]{1,3}$' or v::text::int>335)
      or not exists(select from pg_catalog.pg_timezone_names where name=data->>'zone') then
      raise exception 'Invalid weekly availability';
    end if;
    return details||jsonb_build_object('zone',data->>'zone','weekly',data->'weekly');
  end if;
  if jsonb_array_length(data->'slots') not between 1 and 500 or exists(
    select from jsonb_array_elements_text(data->'slots') s where s is null or
    s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00[.]000Z$' or s::timestamptz<=now()
  ) then raise exception 'Select future meeting times.'; end if;
  return details;
end $$;
revoke all on function biglittle.validate_offer(jsonb) from public,anon,authenticated;

create or replace function public.biglittle_meeting(op text,data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me integer;
  peer integer := (data->>'peer')::integer;
  pid integer := (data->>'project')::integer;
  room_key text := 'p'||pid;
  m biglittle.meetings;
  secret_key text;
  payload jsonb;
  history_rows jsonb;
  result jsonb;
  guests integer[];
  project_name text;
  msg text;
  event_nonce uuid := gen_random_uuid();
  message_id bigint;
  starts_at timestamptz;
  ends_at timestamptz;
  local_start timestamp;
  viewer_zone text := data->>'viewerZone';
  participants integer[];
  notice text;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then raise exception 'Sign in with a profile'; end if;
  if (pid is null)=(peer is null) then raise exception 'Choose one conversation'; end if;
  if op in ('history','since') then
    -- Delegate membership checks, decryption and pagination to the existing chat APIs.
    if pid is null then
      history_rows:=public.biglittle_chat(op,peer,null,null,(data->>'cursor_id')::bigint);
    else
      history_rows:=public.biglittle_room(op,room_key,null,null,(data->>'cursor_id')::bigint);
    end if;
    select coalesce(jsonb_agg(row_data || case when mt.id is null then '{}'::jsonb else
      jsonb_build_object('meeting',extensions.pgp_sym_decrypt(mt.offer,
        (select decrypted_secret from vault.decrypted_secrets where name='biglittle_chat_v1'))::jsonb ||
        jsonb_build_object('id',mt.id,'chosen',mt.chosen,'hostName',host.name,
          'accepted',1+cardinality(mt.accepted),'declined',cardinality(mt.declined),
          'closed',mt.guests<@mt.declined,
          'response',case when me=mt.host then 'host' when me=any(mt.accepted) then 'accepted'
            when me=any(mt.declined) then 'declined' when me=any(mt.guests) then 'pending' else 'observer' end))
      end order by ord),'[]') into result
      from jsonb_array_elements(history_rows) with ordinality as rows(row_data,ord)
      left join biglittle.meetings mt on (mt.project is not null)=(pid is not null)
        and mt.last_message=(row_data->>'id')::bigint
      left join public.people host on host.id=mt.host;
    return result;
  end if;
  if op not in ('invite','confirm','decline') or op is null then raise exception 'Invalid meeting action'; end if;
  select decrypted_secret into strict secret_key from vault.decrypted_secrets where name='biglittle_chat_v1';
  if pid is not null then
    select p.pitch->>'title',array(
      select distinct (a->>'member')::int from jsonb_array_elements(p.pitch->'openings') o,
        jsonb_array_elements(o->'applications') a where a->>'status'='Accepted'
    ) into project_name,guests from biglittle.projects p
      where p.id=pid and (op<>'invite' or p.owner=me) for update;
    if not found then raise exception 'Only the project organizer can schedule a meeting.'; end if;
    if cardinality(guests)=0 then raise exception 'Add a teammate before scheduling a meeting.'; end if;
  else
    guests:=array[peer];
  end if;

  if op='invite' then
    payload:=biglittle.validate_offer(data)||jsonb_build_object('title',project_name);
    insert into biglittle.meetings(host,token,project,guests,offer)
      values(me,(data->>'token')::uuid,pid,guests,extensions.pgp_sym_encrypt(payload::text,secret_key,'cipher-algo=aes256'))
      on conflict(host,token) do nothing returning * into m;
    if not found then return 'true'; end if;
    msg:='Meeting invitation';
  else
    select * into m from biglittle.meetings where id=(data->>'id')::uuid
      and project is not distinct from pid and (pid is not null or host=peer)
      and me=any(biglittle.meetings.guests) for update;
    if not found or (pid is not null and not me=any(guests)) then raise exception 'Invitation unavailable'; end if;
    if me=any(m.accepted) or me=any(m.declined) then raise exception 'You already responded.'; end if;
    if m.chosen<=now() then raise exception 'The meeting has started.'; end if;
    if op='decline' then
      m.declined:=array_append(m.declined,me);
      msg:='Meeting invitation declined';
    else
      payload:=extensions.pgp_sym_decrypt(m.offer,secret_key)::jsonb;
      starts_at:=(data->>'slot')::timestamptz;
      if starts_at is null or not isfinite(starts_at) or starts_at<=now() then raise exception 'Choose a future time.'; end if;
      if m.chosen is not null then
        if starts_at<>m.chosen then raise exception 'A teammate already chose a time. Review the confirmed meeting.'; end if;
      elsif payload ? 'weekly' then
        if not exists(select from pg_catalog.pg_timezone_names where name=viewer_zone) then raise exception 'Invalid time zone'; end if;
        local_start:=starts_at at time zone (payload->>'zone');
        if (starts_at at time zone viewer_zone)::date>=(now() at time zone viewer_zone)::date+7
          or extract(second from local_start)<>0 or extract(minute from local_start) not in (0,30)
          or not ((payload->'weekly') @> jsonb_build_array((extract(isodow from local_start)::int-1)*48+
            extract(hour from local_start)::int*2+extract(minute from local_start)::int/30))
          then raise exception 'Time unavailable'; end if;
      elsif ((payload->'slots') ? (data->>'slot')) is not true then
        raise exception 'Time unavailable';
      end if;
      ends_at:=starts_at+make_interval(mins=>(payload->>'duration')::int);
      participants:=case when m.chosen is null then array[m.host,me] else array[me] end;
      perform pg_advisory_xact_lock(927345610);
      if exists(select from biglittle.interview_bookings where (host=any(participants) or guest=any(participants))
        and starts<ends_at and ends>starts_at) then raise exception 'That time is already booked.'; end if;
      insert into biglittle.interview_bookings(host,guest,starts,ends) values(m.host,me,starts_at,ends_at);
      notice:=format(E'Meeting scheduled%s\nOrganizer: %s\nAttendee: %s\nStart: %s UTC\nEnd: %s UTC (%s minutes)\n%s: %s',
        case when pid is null then '' else ' for '||project_name end,(select name from public.people where id=m.host),
        (select name from public.people where id=me),to_char(starts_at at time zone 'UTC','YYYY-MM-DD HH24:MI'),
        to_char(ends_at at time zone 'UTC','YYYY-MM-DD HH24:MI'),payload->>'duration',payload->>'mode',payload->>'location');
      insert into biglittle.interview_mail(recipient,body)
        select u.email,notice from auth.users u join public.people p on p.user_id=u.id
        where p.id=any(participants) and nullif(u.email,'') is not null;
      msg:=case when m.chosen is null then 'Meeting confirmed' else 'Joined the meeting' end;
      m.chosen:=starts_at;
      m.accepted:=array_append(m.accepted,me);
    end if;
  end if;

  -- Use the normal chat locks and access checks. A failed send rolls back the booking and email queue.
  if pid is null then
    perform public.biglittle_chat('send',peer,msg,event_nonce);
    select id into strict message_id from biglittle.chat_messages where sender=me and recipient=peer and chat_messages.nonce=event_nonce;
  else
    perform public.biglittle_room('send',room_key,msg,event_nonce);
    select id into strict message_id from biglittle.room_messages r where r.sender=me and r.room=room_key and r.nonce=event_nonce;
  end if;
  update biglittle.meetings set last_message=message_id,chosen=m.chosen,accepted=m.accepted,declined=m.declined where id=m.id;
  return 'true';
end $$;
revoke all on function public.biglittle_meeting(text,jsonb) from public,anon;
grant execute on function public.biglittle_meeting(text,jsonb) to authenticated;
-- Upgrade only the original Resend worker. Leave the Gmail worker and cron schedule intact.
do $upgrade$
declare
  worker text;
begin
  select pg_get_functiondef(to_regprocedure('biglittle.deliver_interview_mail()')) into worker;
  if worker like '%api.resend.com%' and strpos(worker,'''subject'',''BigLittle interview scheduled''')>0 then
    execute replace(worker,'''subject'',''BigLittle interview scheduled''',
      $subject$'subject',case when mail.body like 'Meeting scheduled%' then 'BigLittle meeting scheduled'
             else 'BigLittle interview scheduled' end$subject$);
  end if;
end
$upgrade$;
notify pgrst,'reload schema';
commit;
