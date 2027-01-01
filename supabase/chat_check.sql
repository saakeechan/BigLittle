-- Read-only, before and after chat.sql. Returns metadata only.
-- Run this first statement separately. All readiness flags must be true.
select
  to_regclass('public.people') is not null
    and to_regclass('biglittle.activity') is not null
    and to_regprocedure('auth.uid()') is not null as app_ready,
  to_regprocedure('extensions.gen_random_bytes(integer)') is not null
    and to_regprocedure('extensions.pgp_sym_encrypt(text,text,text)') is not null
    and to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is not null as pgcrypto_ready,
  to_regclass('vault.secrets') is not null
    and to_regclass('vault.decrypted_secrets') is not null
    and exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                where n.nspname='vault' and p.proname='create_secret'
                  and has_function_privilege(p.oid,'EXECUTE')) as vault_ready;

-- Second statement. Before activation, object counts are zero and access flags
-- are false. Afterwards expect 2 tables, 2 with RLS, 1 RPC, 1 Vault entry,
-- and only authenticated_rpc_access true among the access flags.
with tables as (
  select oid, relrowsecurity from pg_class
  where relnamespace='biglittle'::regnamespace and relname in ('chat_messages','chat_pins')
), rpc as (
  select to_regprocedure('public.biglittle_chat(text,integer,text,uuid,bigint)') as id
), clients as (
  select oid from pg_roles where rolname in ('anon','authenticated')
)
select
  (select count(*) from tables) as chat_tables,
  (select count(*) from tables where relrowsecurity) as rls_tables,
  (select count(*) from pg_proc where pronamespace='public'::regnamespace
    and proname='biglittle_chat') as chat_functions,
  (select count(*) from vault.secrets where name='biglittle_chat_v1') as key_entries,
  exists (select 1 from clients r cross join tables t
          where has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as client_table_access,
  exists (select 1 from clients r where has_schema_privilege(r.oid,'vault','USAGE')
          and has_column_privilege(r.oid,'vault.decrypted_secrets','decrypted_secret','SELECT')) as client_vault_access,
  coalesce(has_function_privilege('anon',rpc.id,'EXECUTE'),false) as anon_rpc_access,
  coalesce(has_function_privilege('authenticated',rpc.id,'EXECUTE'),false) as authenticated_rpc_access
from rpc;
