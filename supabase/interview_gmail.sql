-- Apply after interview_email.sql. Keep the existing cron entry and queue.
begin;

alter table biglittle.interview_mail
  add column claim_id uuid,
  add column gmail_message_id text,
  add column retry_after timestamptz,
  add column gmail_attempts integer not null default 0;

-- A committed claim is a send barrier. Never expire it automatically: the
-- worker could have died after Gmail accepted the message.
create function public.biglittle_gmail_claim()
returns jsonb language sql security definer set search_path='' as $$
  with candidate as (
    select id from biglittle.interview_mail
    where delivered is null and claim_id is null
      and (attempted is null or retry_after <= now())
      and gmail_attempts < 5
    order by attempted nulls first, id
    limit 1 for update skip locked
  )
  update biglittle.interview_mail m
  set claim_id=gen_random_uuid(), attempted=now(), first_attempt=coalesce(first_attempt,now()),
      retry_after=null, last_status=null, gmail_attempts=gmail_attempts+1
  from candidate where m.id=candidate.id
  returning jsonb_build_object('claim',m.claim_id,'recipient',m.recipient,'body',m.body)
$$;

create function public.biglittle_gmail_finish(ticket uuid, status_code integer, message_id text)
returns boolean language sql security definer set search_path='' as $$
  with finished as (
    update biglittle.interview_mail
    set last_status=status_code, gmail_message_id=message_id,
        delivered=case when message_id is not null then now() end,
        retry_after=case when status_code in (401,429) and gmail_attempts<5
          then now()+interval '10 minutes' end,
        claim_id=null
    where claim_id=ticket and delivered is null
      and ((status_code=200 and nullif(message_id,'') is not null)
        or (status_code between 400 and 499 and status_code<>408 and message_id is null))
    returning id
  )
  select exists(select 1 from finished)
$$;

revoke all on function public.biglittle_gmail_claim(),
  public.biglittle_gmail_finish(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.biglittle_gmail_claim(),
  public.biglittle_gmail_finish(uuid,integer,text) to service_role;

-- The existing biglittle-interview-mail job calls this same function every minute.
create or replace function biglittle.deliver_interview_mail()
returns void language plpgsql security definer set search_path='' as $$
declare worker_key text;
begin
  if not exists(select 1 from biglittle.interview_mail
    where delivered is null and claim_id is null and gmail_attempts<5
      and (attempted is null or retry_after<=now())) then return; end if;
  select decrypted_secret into worker_key from vault.decrypted_secrets
    where name='interview_gmail_worker_key';
  if nullif(trim(worker_key),'') is null then return; end if;
  perform net.http_post(
    url:='https://hkulrhdssjagadrvsxxk.supabase.co/functions/v1/biglittle-gmail',
    headers:=jsonb_build_object('Content-Type','application/json','X-Worker-Key',worker_key),
    body:='{}'::jsonb, timeout_milliseconds:=55000);
end $$;
revoke all on function biglittle.deliver_interview_mail() from public,anon,authenticated;
commit;
