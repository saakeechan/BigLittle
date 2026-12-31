# Gmail interview confirmations

The booking RPC already queues one message per participant. Keep that queue and the existing `biglittle-interview-mail` cron job. The Gmail migration replaces the worker called by the job. It leaves the original Resend migration in the installation history.

## Sender setup for a future rollout

1. Enable the Gmail API in a Google Cloud project you administer. Configure the OAuth audience as External and request only `https://www.googleapis.com/auth/gmail.send`. Use Production for ongoing sending. External apps in Testing receive refresh tokens that expire after seven days for this scope. Complete any Google consent or verification requirements that apply.
2. Create a **Desktop app** OAuth client. Download its JSON to a private location outside the repository and synced folders. The loopback callback is exactly `http://127.0.0.1:53682/oauth2callback`. Desktop clients support loopback redirects. The helper listens only on that machine for five minutes and uses state and PKCE. Keep the browser on the same computer.
3. With Node 20 or newer, run `node supabase/gmail-setup.mjs <desktop-client.json> <new-private-file.env>` using your own paths. Open the printed URL, select the intended Gmail account and approve sending. The helper requests offline access and creates a new file containing `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN`. It refuses to overwrite a file. Keep the output private and remove it after importing the secrets. Never paste credentials into chat or commit them.
4. As a Supabase project administrator, add the three values to Edge Function secrets. Set `GMAIL_FROM` to the exact authorized Gmail address. Create a random 32-byte or stronger secret and store the same value as `GMAIL_WORKER_KEY` in Edge Function secrets and `interview_gmail_worker_key` in Vault. Use a single line without whitespace. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server. Treat access to the database and pg_net request queue as privileged.
5. When authorized to roll out, deploy `biglittle-gmail` with `--no-verify-jwt`. The function authenticates the cron request with the shared key before any token or queue access. Only the service role can invoke the queue RPCs. Check the project URL in `interview_gmail.sql` before applying it. Apply it once after `project_applications.sql` and `interview_email.sql`. The existing cron schedule needs no edit. Pending unattempted rows become eligible immediately. Check older attempts separately before switching.
6. With separate permission for a real delivery test, use a test booking with two controlled addresses. Check both inboxes, the sender's Sent folder and the two Gmail message IDs in the queue. Replies go to the personal Gmail account.

## Recovery

The worker refreshes access before claiming rows. Each claim commits before sending, and only that claim can record an outcome. A Gmail success with a message ID marks provider acceptance. It cannot confirm inbox placement.

HTTP 401 and 429 retry after ten minutes, up to five attempts. Other definite 4xx rejections require review. Network errors, HTTP 408, 5xx, unreadable successes and failed outcome writes leave the claim in place indefinitely. Previously attempted Resend rows also stay parked. Check Gmail Sent or the earlier provider before deciding whether to requeue. Never reset a claim while its worker may still be running. A lost response can leave a message unsent or already accepted.

Review parked rows as a database administrator with this read-only query.

```sql
select id, attempted, last_status, gmail_attempts, claim_id is not null as claimed
from biglittle.interview_mail
where delivered is null and attempted is not null and retry_after is null
order by attempted;
```

## Offline checks

- Run `node --test supabase/tests/interview_gmail.test.mjs` with Node 20 or newer. It uses mock HTTP and queue calls. It never starts the OAuth listener or sends email.
- On a disposable local Supabase database with an empty queue, apply the migrations in order and run `psql -v ON_ERROR_STOP=1 -f supabase/tests/interview_gmail.sql`. The SQL test rolls back its fixtures and never invokes the HTTP worker.
