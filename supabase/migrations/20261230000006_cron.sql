-- Server-side schedules. pg_cron runs in UTC; the functions themselves work in Asia/Kolkata.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('fw-automations', '*/15 * * * *', 'select public.run_due_automations()');

-- Calls the Edge Function only after both Vault secrets exist (see README, "Cron setup").
select cron.schedule('fw-dispatch', '*/5 * * * *', $job$
  select net.http_post(
    url     := u.decrypted_secret,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', s.decrypted_secret),
    body    := '{}'::jsonb
  )
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'dispatch_url' and s.name = 'dispatch_secret'
    and exists (select 1 from public.message_logs where status in ('queued', 'sending'))
$job$);
