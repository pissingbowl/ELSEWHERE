-- Switches on pg_cron and schedules the nightly Walk now cleanup (09:15 UTC, 3:15 AM in Chicago).
-- Applied Dec 4, 2026 on Charlie's "Switch it on". To stop it: select cron.unschedule('purge-walk-now');
create extension if not exists pg_cron;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'purge-walk-now';
  perform cron.schedule('purge-walk-now', '15 9 * * *', 'select private.purge_walk_now()');
end $$;
