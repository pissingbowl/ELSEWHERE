-- Walk now retention: finished Walk now sessions are removed after a set number of days (30 to start).
-- Applied Dec 4, 2026 with the launch-web merge, on Charlie's go.
--
-- What goes:
--   * live_walks that ended (or were left open with no heartbeat) more than N days ago and aren't shared,
--   * live_matches that ended more than N days ago,
--   * live_nods older than N days. The five-a-day limit only ever looks at today.
-- Deleting a walk also deletes its matches and nods (on delete cascade in 20261204060000_walk_now.sql).
-- What stays: a walk its walker has shared, for as long as it stays shared. Unsharing it lets the next run remove it.
-- Trailmate legs, daily miles, postcards and nods between Trailmates are not touched.
--
-- The one setting: private.app_config, key 'walk_now_keep_days'. To change it later:
--   update private.app_config set value = '60' where key = 'walk_now_keep_days';

create table if not exists private.app_config (
  key text primary key,
  value text not null,
  note text,
  updated_at timestamptz not null default now()
);
revoke all on private.app_config from public, anon, authenticated;

insert into private.app_config (key, value, note)
values ('walk_now_keep_days', '30', 'Days a finished Walk now session is kept before purge_walk_now removes it. Shared walks stay while shared.')
on conflict (key) do nothing;

create or replace function private.purge_walk_now()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  keep int := greatest(1, coalesce((select value::int from private.app_config where key = 'walk_now_keep_days'), 30));
  cutoff timestamptz := now() - make_interval(days => keep);
  n_matches int; n_walks int; n_nods int;
begin
  delete from public.live_matches where ended_at is not null and ended_at < cutoff;
  get diagnostics n_matches = row_count;

  delete from public.live_walks
   where shared_at is null
     and ((ended_at is not null and ended_at < cutoff)
       or (ended_at is null and beat_at < cutoff));
  get diagnostics n_walks = row_count;

  delete from public.live_nods where created_at < cutoff;
  get diagnostics n_nods = row_count;

  return jsonb_build_object('keep_days', keep, 'matches', n_matches, 'walks', n_walks, 'nods', n_nods);
end;
$$;
revoke all on function private.purge_walk_now() from public, anon, authenticated;

-- Run it every night at 09:15 UTC (3:15 AM in Chicago) if pg_cron is switched on for the project.
-- pg_cron was off when this was applied, so nothing is scheduled yet: switch it on under
-- Database > Extensions and run this block again, or call `select private.purge_walk_now();` by hand.
-- (private.app_settings already holds the admin code hash, hence the separate app_config table.)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'purge-walk-now';
    perform cron.schedule('purge-walk-now', '15 9 * * *', 'select private.purge_walk_now()');
  end if;
end $$;
