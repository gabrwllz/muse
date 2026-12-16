create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid)
from cron.job
where jobname = 'muse-push-reminders';

select cron.schedule(
  'muse-push-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'muse_push_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'muse_push_api_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'muse_push_cron_secret')
    ),
    body := jsonb_build_object('invoked_at', now())
  );
  $$
);
