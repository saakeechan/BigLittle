-- Run after chat.sql. Weekly slots start Monday at midnight in Atlanta.
begin;
create table if not exists biglittle.study_groups (
  id integer generated always as identity primary key,
  owner integer not null references public.people(id) on delete cascade,
  course text not null check(course ~ '^[A-Z]{1,8} [0-9]{3,5}[A-Z]?$'),
  section text not null check(length(section)<=20),
  focus text not null check(length(focus)<=1500),
  capacity integer check(capacity>=2),
  location text not null check(length(location) between 1 and 240),
  private_meeting boolean not null default true,
  slot integer check(slot between 0 and 335)
);
alter table biglittle.study_groups add column if not exists duration integer not null default 30
  check(duration between 1 and 960 and (slot is null or (slot%48)*30+duration<=1440));
alter table biglittle.study_groups add column if not exists closed_at timestamptz,
  add column if not exists violation_at timestamptz;
create index if not exists study_by_owner on biglittle.study_groups(owner);
create table if not exists biglittle.study_reports (
  group_id integer references biglittle.study_groups(id) on delete cascade,
  reporter integer references public.people(id) on delete cascade,
  reason text not null check(reason in ('Non-academic activities','Spam or advertising','Inappropriate content','Academic dishonesty')),
  details text not null default '' check(length(details)<=500),
  reported_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  primary key(group_id,reporter)
);
alter table biglittle.study_reports enable row level security;
revoke all on biglittle.study_reports from public,anon,authenticated;

-- Supabase SQL Editor only. A closed group remains reviewable.
create or replace view biglittle.study_review_queue as
  select s.id as group_id,s.course,s.focus,s.owner,s.closed_at,
    count(*) as reports,count(*)>=2 as flagged,
    min(r.reported_at) as first_report,
    jsonb_agg(jsonb_build_object('reason',r.reason,'details',r.details)
      order by r.reported_at) as feedback
  from biglittle.study_groups s join biglittle.study_reports r on s.id=r.group_id
  where r.reviewed_at is null
  group by s.id order by flagged desc,reports desc,first_report;
revoke all on biglittle.study_review_queue from public,anon,authenticated;

create or replace function biglittle.review_study_group(gid integer, decision text)
returns void language plpgsql set search_path='' as $$
begin
  if decision is null or decision not in ('dismiss','confirm') then
    raise exception 'Choose dismiss or confirm';
  end if;
  perform 1 from biglittle.study_groups where id=gid for update;
  update biglittle.study_reports set reviewed_at=clock_timestamp()
    where group_id=gid and reviewed_at is null;
  if not found then raise exception 'No pending reports'; end if;
  if decision='confirm' then
    update biglittle.study_groups set closed_at=coalesce(closed_at,now()),violation_at=now() where id=gid;
  end if;
end
$$;
revoke all on function biglittle.review_study_group(integer,text) from public,anon,authenticated;
create table if not exists biglittle.study_members (
  group_id integer references biglittle.study_groups(id) on delete cascade,
  member integer references public.people(id) on delete cascade,
  accepted boolean not null default false,
  weekly jsonb not null,
  primary key(group_id,member)
);
create index if not exists study_by_member on biglittle.study_members(member,group_id);
create table if not exists biglittle.room_messages (
  id bigint generated always as identity primary key,
  room text not null,
  sender integer not null references public.people(id) on delete cascade,
  nonce uuid not null,
  ciphertext bytea not null,
  sent_at timestamptz not null default clock_timestamp(),
  unique(room,sender,nonce)
);
create index if not exists room_history on biglittle.room_messages(room,id desc);
alter table biglittle.study_groups enable row level security;
alter table biglittle.study_members enable row level security;
alter table biglittle.room_messages enable row level security;
revoke all on biglittle.study_groups,biglittle.study_members,biglittle.room_messages from public,anon,authenticated;

create or replace function biglittle.next_study_session(slot integer)
returns timestamptz language sql stable strict set search_path='' as $$
  with local_start as (
    select date_trunc('week',now() at time zone 'America/New_York') + slot*interval '30 minutes' as t
  )
  select min(d at time zone 'America/New_York')
  from local_start, lateral generate_series(t,t+interval '14 days',interval '7 days') d
  where d at time zone 'America/New_York'>now()
    and (d at time zone 'America/New_York') at time zone 'America/New_York'=d
$$;

-- Serialize creates and transitions to active, including scheduling by another member.
create or replace function biglittle.check_study_limit(organizer integer)
returns void language plpgsql set search_path='' as $$
declare
  restricted_until timestamptz;
begin
  perform pg_advisory_xact_lock(7821,organizer);
  select max(v.violation_at)+interval '30 days' into restricted_until
  from biglittle.study_groups v where v.owner=organizer and v.violation_at>now()-interval '30 days'
    and exists(select from biglittle.study_groups prior where prior.owner=organizer and prior.id<>v.id
      and prior.violation_at between v.violation_at-interval '90 days' and v.violation_at);
  if restricted_until>now() then
    raise exception 'Study group creation paused until % after repeated confirmed violations.',
      to_char(restricted_until at time zone 'America/New_York','Mon DD, YYYY HH12:MI AM')||' ET';
  end if;
  if (select count(*) from biglittle.study_groups s where s.owner=organizer
      and s.closed_at is null and s.slot is not null and
      (select count(*) from biglittle.study_members where group_id=s.id and accepted)>=2)>=3 then
    raise exception 'Organizers can run up to three active study groups. Close an existing group first.';
  end if;
end
$$;
revoke all on function biglittle.check_study_limit(integer) from public,anon,authenticated;

create or replace function public.biglittle_study(op text, data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me integer;
  gid integer := (data->>'id')::integer;
  target integer := (data->>'member')::integer;
  g biglittle.study_groups;
  weekly_slots jsonb := data->'weekly';
  total integer;
  result jsonb;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then raise exception 'Sign in with a profile'; end if;
  if op='list' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'owner',s.owner,'course',s.course,'section',s.section,'focus',s.focus,
      'reported',exists(select from biglittle.study_reports where group_id=s.id and reporter=me),
      'capacity',s.capacity,'privateMeeting',s.private_meeting,'joined',coalesce(m.accepted,false),
      'pending',m.accepted is false,'members',roster.ids,'active',s.slot is not null and roster.total>=2,
      'requests',case when s.owner=me then coalesce((select jsonb_agg(member order by member)
         from biglittle.study_members where group_id=s.id and not accepted),'[]') else '[]' end,
      'availability',case when m.accepted then roster.availability end,
      'location',case when m.accepted or not s.private_meeting then s.location end,
      'slot',case when m.accepted or not s.private_meeting then s.slot end,
      'duration',case when m.accepted or not s.private_meeting then s.duration end,
      'next',case when roster.total>=2 and (m.accepted or not s.private_meeting)
         then biglittle.next_study_session(s.slot) end
    ) order by s.id desc),'[]') into result
    from biglittle.study_groups s
    left join biglittle.study_members m on m.group_id=s.id and m.member=me
    cross join lateral (
      select jsonb_agg(member order by member) ids,count(*) total,jsonb_object_agg(member,weekly) availability
      from biglittle.study_members where group_id=s.id and accepted
    ) roster where s.closed_at is null;
    return result;
  end if;
  if op='create' then perform biglittle.check_study_limit(me); end if;
  if op in ('create','join','availability') then
    if jsonb_typeof(weekly_slots) is distinct from 'array' or jsonb_array_length(weekly_slots) not between 1 and 336
       or exists(select from jsonb_array_elements(weekly_slots) v where v::text !~ '^[0-9]{1,3}$' or v::text::integer>335)
       then raise exception 'Mark at least one weekly time'; end if;
  end if;
  if op='create' then
    if (select count(*) from regexp_matches(data->>'focus','\S+','g')) not between 1 and 49
      then raise exception 'Use 1 to 49 words for the group focus'; end if;
    insert into biglittle.study_groups(owner,course,section,focus,capacity,private_meeting,location,slot,duration)
      values(me,upper(trim(data->>'course')),coalesce(upper(trim(data->>'section')),''),trim(data->>'focus'),
      (data->>'capacity')::int,coalesce((data->>'privateMeeting')::boolean,true),trim(data->>'location'),(data->>'slot')::int,
      coalesce((data->>'duration')::int,30))
      returning id into gid;
    insert into biglittle.study_members values(gid,me,true,weekly_slots);
    return to_jsonb(gid);
  end if;
  select * into g from biglittle.study_groups where id=gid and closed_at is null for update;
  if not found then raise exception 'Group unavailable'; end if;
  select count(*) into total from biglittle.study_members where group_id=gid and accepted;
  if op in ('join','accept') and total>=g.capacity then raise exception 'This study group is full'; end if;
  if op='report' and g.owner<>me then
    insert into biglittle.study_reports(group_id,reporter,reason,details)
      values(gid,me,data->>'reason',coalesce(trim(data->>'details'),''))
      on conflict(group_id,reporter) do nothing;
  elsif op='close' and g.owner=me then
    update biglittle.study_groups set closed_at=now() where id=gid;
  elsif op='join' then
    insert into biglittle.study_members values(gid,me,false,weekly_slots) on conflict do nothing;
  elsif op in ('accept','decline') and g.owner=me then
    if op='accept' then
      if total=1 and g.slot is not null then perform biglittle.check_study_limit(g.owner); end if;
      update biglittle.study_members set accepted=true where group_id=gid and member=target and not accepted;
    else
      delete from biglittle.study_members where group_id=gid and member=target and not accepted;
    end if;
    if not found then raise exception 'Request already handled'; end if;
  elsif op='leave' and g.owner<>me then
    delete from biglittle.study_members where group_id=gid and member=me;
  elsif op='availability' then
    update biglittle.study_members set weekly=weekly_slots where group_id=gid and member=me and accepted;
    if not found then raise exception 'Membership required'; end if;
  elsif op='schedule' and exists(select from biglittle.study_members where group_id=gid and member=me and accepted) then
    if total>=2 and g.slot is null and data->>'slot' is not null then
      perform biglittle.check_study_limit(g.owner);
    end if;
    if g.slot is distinct from (data->>'previous')::integer then raise exception 'The meeting time changed. Please review the new time.'; end if;
    if data ? 'previousDuration' and g.duration is distinct from (data->>'previousDuration')::int then
      raise exception 'Session length changed. Reopen the group to review.';
    end if;
    update biglittle.study_groups set slot=(data->>'slot')::int,
      duration=coalesce((data->>'duration')::int,g.duration) where id=gid;
  else raise exception 'Action unavailable';
  end if;
  return to_jsonb(gid);
end
$$;

-- Derive access on every read and send. Removed members lose access immediately.
create or replace function biglittle.rooms_for(person integer)
returns table(room_key text,title text) language sql stable set search_path='' as $$
  select 's'||s.id,concat_ws(' · ',s.course,nullif(s.section,''),left(s.focus,70))
    from biglittle.study_groups s join biglittle.study_members m on m.group_id=s.id
    where m.member=person and m.accepted and s.closed_at is null
  union all
  select 'p'||p.id,p.pitch->>'title' from biglittle.projects p
    where p.owner=person or exists(
      select from jsonb_array_elements(p.pitch->'openings') o,
        jsonb_array_elements(o->'applications') a
      where a->>'status'='Accepted' and (a->>'member')::int=person)
$$;
revoke all on function biglittle.rooms_for(integer) from public,anon,authenticated;

create or replace function public.biglittle_room(op text, room_id text default null, body text default null,
  request_id uuid default null, cursor_id bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me integer;
  secret_key text;
  result jsonb;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then raise exception 'Sign in with a profile'; end if;
  if op='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',r.room_key,'name',r.title,'pinned',false,
      'last',latest.id,'sent',latest.sent_at,'mine',latest.sender=me) order by r.room_key),'[]')
    into result from biglittle.rooms_for(me) r left join lateral (
      select id,sent_at,sender from biglittle.room_messages where room=r.room_key order by id desc limit 1
    ) latest on true;
    return result;
  end if;
  if not exists(select from biglittle.rooms_for(me) where room_key=room_id) then raise exception 'Membership required'; end if;
  select decrypted_secret into strict secret_key from vault.decrypted_secrets where name='biglittle_chat_v1';
  if op='send' then
    if request_id is null or body is null or body !~ '[^[:space:]]' or length(body)>4000 then raise exception 'Invalid message'; end if;
    perform pg_advisory_xact_lock(hashtextextended(room_id,0));
    insert into biglittle.room_messages(room,sender,nonce,ciphertext)
      values(room_id,me,request_id,extensions.pgp_sym_encrypt(body,secret_key,'cipher-algo=aes256'))
      on conflict(room,sender,nonce) do nothing;
    return 'true';
  elsif op in ('history','since') then
    select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'mine',m.sender=me,'sent',m.sent_at,
      'sender',p.name,'text',extensions.pgp_sym_decrypt(m.ciphertext,secret_key)) order by m.id),'[]')
    into result from (
      select * from biglittle.room_messages where room=room_id and
        (case when op='since' then id>cursor_id else cursor_id is null or id<cursor_id end)
      order by case when op='since' then id else -id end limit 50
    ) m join public.people p on p.id=m.sender;
    return result;
  end if;
  raise exception 'Unknown room action';
end
$$;
revoke all on function public.biglittle_study(text,jsonb),public.biglittle_room(text,text,text,uuid,bigint) from public,anon;
grant execute on function public.biglittle_study(text,jsonb),public.biglittle_room(text,text,text,uuid,bigint) to authenticated;
commit;
