create extension if not exists pg_cron;
alter table biglittle.interview_mail add column first_attempt timestamptz, add column last_status integer;

-- Vault secrets: interview_resend_key and interview_from_email.
-- delivered records provider acceptance. Resend deduplicates for 24 hours.
create function biglittle.deliver_interview_mail() returns void language plpgsql security definer set search_path='' as $$
declare api_key text; sender text; mail biglittle.interview_mail;
begin
 perform pg_advisory_xact_lock(927345611);
 update biglittle.interview_mail m
 set last_status=r.status_code, delivered=case when r.status_code between 200 and 299 then now() end
 from net._http_response r where m.request_id=r.id and m.delivered is null;
 select decrypted_secret into api_key from vault.decrypted_secrets where name='interview_resend_key';
 select decrypted_secret into sender from vault.decrypted_secrets where name='interview_from_email';
 if nullif(trim(api_key),'') is null or nullif(trim(sender),'') is null then return; end if;
 for mail in
   select * from biglittle.interview_mail
   where delivered is null and (attempted is null or attempted<now()-interval '10 minutes')
     and (first_attempt is null or first_attempt>now()-interval '23 hours')
     and coalesce(last_status,0) not in (400,422)
   order by attempted nulls first limit 20
 loop
   update biglittle.interview_mail
   set attempted=now(),first_attempt=coalesce(first_attempt,now()),
       request_id=net.http_post(
         url:='https://api.resend.com/emails',
         headers:=jsonb_build_object('Authorization','Bearer '||trim(api_key),
           'Content-Type','application/json','Idempotency-Key',mail.id),
         body:=jsonb_build_object('from',trim(sender),'to',jsonb_build_array(mail.recipient),
           'subject',case when mail.body like 'Meeting scheduled%' then 'BigLittle meeting scheduled'
             else 'BigLittle interview scheduled' end,'text',mail.body),
         timeout_milliseconds:=15000)
   where id=mail.id;
 end loop;
end $$;
revoke all on function biglittle.deliver_interview_mail() from public,anon,authenticated;
select cron.schedule('biglittle-interview-mail','* * * * *','select biglittle.deliver_interview_mail()');
