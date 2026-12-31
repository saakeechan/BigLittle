-- Disposable local database only, after the three application/email migrations.
-- No HTTP requests. Roll back even the test fixtures.
begin;
lock table biglittle.interview_mail in exclusive mode;
do $$
declare
  first_mail jsonb;
  second_mail jsonb;
  ticket uuid;
  attempt int;
begin
  if exists(select 1 from biglittle.interview_mail) then
    raise exception 'Run against an empty local queue';
  end if;
  if has_function_privilege('anon','public.biglittle_gmail_claim()','execute')
    or has_function_privilege('authenticated','public.biglittle_gmail_finish(uuid,integer,text)','execute')
    or not has_function_privilege('service_role','public.biglittle_gmail_claim()','execute') then
    raise exception 'Incorrect RPC privileges';
  end if;
  insert into biglittle.interview_mail(recipient,body,attempted,delivered) values
    ('legacy@example.org','prior attempt',now(),null),
    ('done@example.org','already sent',now(),now()),
    ('applicant@example.org','meeting',null,null),
    ('host@example.org','meeting',null,null);
  first_mail:=public.biglittle_gmail_claim();
  second_mail:=public.biglittle_gmail_claim();
  if first_mail is null or second_mail is null or first_mail->>'recipient'=second_mail->>'recipient'
    or public.biglittle_gmail_claim() is not null then
    raise exception 'Expected two separate claims';
  end if;
  ticket:=(first_mail->>'claim')::uuid;
  if public.biglittle_gmail_finish(ticket,503,null) or public.biglittle_gmail_finish(ticket,200,null) then
    raise exception 'Uncertain send must stay claimed';
  end if;
  ticket:=(second_mail->>'claim')::uuid;
  if not public.biglittle_gmail_finish(ticket,200,'gmail-id')
    or public.biglittle_gmail_finish(ticket,200,'duplicate') then
    raise exception 'Expected a single successful completion';
  end if;
  if not exists(select 1 from biglittle.interview_mail where gmail_message_id='gmail-id' and delivered is not null)
    or public.biglittle_gmail_claim() is not null then
    raise exception 'Incorrect completion or replay';
  end if;
  insert into biglittle.interview_mail(recipient,body) values ('retry@example.org','meeting');
  for attempt in 1..5 loop
    ticket:=(public.biglittle_gmail_claim()->>'claim')::uuid;
    if ticket is null or not public.biglittle_gmail_finish(ticket,429,null)
      or public.biglittle_gmail_claim() is not null then
      raise exception 'Expected a delayed retry';
    end if;
    update biglittle.interview_mail set retry_after=now() where recipient='retry@example.org';
  end loop;
  if public.biglittle_gmail_claim() is not null then raise exception 'Retry limit exceeded'; end if;
  insert into biglittle.interview_mail(recipient,body) values ('invalid@example.org','meeting');
  ticket:=(public.biglittle_gmail_claim()->>'claim')::uuid;
  if not public.biglittle_gmail_finish(ticket,400,null) or public.biglittle_gmail_claim() is not null then
    raise exception 'Permanent rejection was retried';
  end if;
end $$;
rollback;
