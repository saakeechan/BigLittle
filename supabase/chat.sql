-- One-time activation. Run chat_check.sql first and again after commit.
-- Executing this file creates the chat secret inside Vault.
begin;
do $preflight$
begin
  if to_regclass('public.people') is null or to_regclass('biglittle.activity') is null
     or to_regprocedure('auth.uid()') is null
     or to_regprocedure('extensions.gen_random_bytes(integer)') is null
     or to_regprocedure('extensions.pgp_sym_encrypt(text,text,text)') is null
     or to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is null then
    raise exception 'Check BigLittle tables, Supabase Auth and pgcrypto in extensions';
  end if;
  if exists (select 1 from pg_proc where pronamespace='public'::regnamespace
             and proname='biglittle_chat')
     or exists (select 1 from vault.secrets where name='biglittle_chat_v1') then
    raise exception 'Existing chat installation or key detected. Review chat_check.sql before proceeding.';
  end if;
  if exists (
    select 1 from pg_roles where rolname in ('anon','authenticated')
      and has_schema_privilege(oid,'vault','USAGE')
      and has_column_privilege(oid,'vault.decrypted_secrets','decrypted_secret','SELECT')
  ) then
    raise exception 'Client role can read decrypted Vault data. Review Vault privileges.';
  end if;
end
$preflight$;

create table biglittle.chat_messages (
  id bigint generated always as identity primary key,
  sender integer not null references public.people(id) on delete cascade,
  recipient integer not null references public.people(id) on delete cascade,
  nonce uuid not null,
  ciphertext bytea not null,
  sent_at timestamptz not null default clock_timestamp(),
  check (sender <> recipient),
  unique (sender, recipient, nonce)
);
create index chat_history on biglittle.chat_messages
  (least(sender,recipient), greatest(sender,recipient), id desc);
create table biglittle.chat_pins (
  member integer references public.people(id) on delete cascade,
  peer integer references public.people(id) on delete cascade,
  primary key (member,peer)
);
alter table biglittle.chat_messages enable row level security;
alter table biglittle.chat_pins enable row level security;
revoke all on biglittle.chat_messages, biglittle.chat_pins from public, anon, authenticated;

create function public.biglittle_chat(
  op text, peer_id integer default null, body text default null,
  request_id uuid default null, cursor_id bigint default null
) returns jsonb language plpgsql security definer set search_path = '' as $chat$
declare
  me integer;
  peers integer[];
  secret_key text;
  result jsonb;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then raise exception 'Sign in with a profile'; end if;

  -- The request is stored on its original sender, even after acceptance.
  select array_agg(p.id) into peers from public.people p
    where p.id<>me and (peer_id is null or p.id=peer_id)
      and exists (select 1 from biglittle.activity a where
        (a.member=me and a.messages->p.id::text->>'status'='Accepted') or
        (a.member=p.id and a.messages->me::text->>'status'='Accepted'));
  if op='list' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',c.id,'pinned',pin.member is not null,'last',latest.id,
      'sent',latest.sent_at,'mine',latest.sender=me
    ) order by (pin.member is not null) desc,latest.id desc nulls last,c.id),'[]')
    into result from unnest(peers) c(id)
    left join biglittle.chat_pins pin on pin.member=me and pin.peer=c.id
    left join lateral (
      select id,sent_at,sender from biglittle.chat_messages
      where least(sender,recipient)=least(me,c.id) and greatest(sender,recipient)=greatest(me,c.id)
      order by id desc limit 1
    ) latest on true;
    return result;
  end if;
  if (peer_id=any(peers)) is not true then raise exception 'Accepted connection required'; end if;
  if op='pin' then
    insert into biglittle.chat_pins values(me,peer_id) on conflict do nothing;
    return 'true';
  elsif op='unpin' then
    delete from biglittle.chat_pins where member=me and peer=peer_id;
    return 'true';
  end if;

  select decrypted_secret into strict secret_key from vault.decrypted_secrets where name='biglittle_chat_v1';
  if op='send' then
    if request_id is null or body is null or body !~ '[^[:space:]]' or length(body)>4000 then
      raise exception 'Enter a message of up to 4000 characters';
    end if;
    -- Serialize sends for a pair so history cursors follow commit order.
    perform pg_advisory_xact_lock(least(me,peer_id),greatest(me,peer_id));
    insert into biglittle.chat_messages(sender,recipient,nonce,ciphertext)
      values(me,peer_id,request_id,extensions.pgp_sym_encrypt(body,secret_key,'cipher-algo=aes256'))
      on conflict (sender,recipient,nonce) do nothing;
    return 'true';
  elsif op in ('history','since') then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.id,'mine',m.sender=me,'sent',m.sent_at,
      'text',extensions.pgp_sym_decrypt(m.ciphertext,secret_key)
    ) order by m.id),'[]') into result from (
      select id,sender,sent_at,ciphertext from biglittle.chat_messages
      where least(sender,recipient)=least(me,peer_id) and greatest(sender,recipient)=greatest(me,peer_id)
        and (case when op='since' then id>cursor_id else cursor_id is null or id<cursor_id end)
      order by case when op='since' then id else -id end
      limit 50
    ) m;
    return result;
  end if;
  raise exception 'Unknown chat action';
end
$chat$;
revoke all on function public.biglittle_chat(text,integer,text,uuid,bigint) from public,anon;
grant execute on function public.biglittle_chat(text,integer,text,uuid,bigint) to authenticated;

-- Only create the secret after the table and function permissions are in place.
do $setup$
begin
  if exists (
    select 1 from pg_roles r cross join pg_class c
    where r.rolname in ('anon','authenticated')
      and c.oid in ('biglittle.chat_messages'::regclass,'biglittle.chat_pins'::regclass)
      and (not c.relrowsecurity or has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
  ) or has_function_privilege('anon','public.biglittle_chat(text,integer,text,uuid,bigint)','EXECUTE') then
    raise exception 'Unexpected chat privileges. Check inherited role grants.';
  end if;
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'biglittle_chat_v1');
end
$setup$;
notify pgrst, 'reload schema';
commit;
