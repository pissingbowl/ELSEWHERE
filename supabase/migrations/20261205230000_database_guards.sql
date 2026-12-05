-- One walker per picked trail name, guaranteed by the database itself.
-- Until now uniqueness lived only in set_trail_name (an advisory lock plus an "if exists" check), so any
-- other write path could still create a duplicate. This adds:
--   * a UNIQUE index on lower(walker_name) for every walker who has picked a name (name_chosen). Case is
--     ignored, so "Quiet Heron" and "quiet heron" count as the same name. New walkers carry a one-word
--     placeholder from their family ("Heron", "Reed") until they pick; those placeholders repeat by design,
--     are never offered in the picker, and are left out of the index.
--   * a CHECK that a name has no leading, trailing or doubled spaces and is at most 60 characters.
--   * set_trail_name tidies the spacing of what it's given, checks every picked name (including the old
--     one-word family names an older app can still send), and turns a unique-index clash into the same
--     'trail name taken' error the app already handles by showing five new names.
-- trail_name_choices is unchanged: it already skips any name a walker holds, numbered names included.
-- Before this was written there were no duplicate names and no untidy spacing.

create unique index if not exists walkers_picked_name_unique
  on public.walkers (lower(walker_name)) where name_chosen;

alter table public.walkers drop constraint if exists walkers_name_tidy;
alter table public.walkers add constraint walkers_name_tidy
  check (walker_name = btrim(walker_name) and walker_name !~ '\s\s' and length(walker_name) between 1 and 60);

create or replace function public.set_trail_name(name text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  nm text := regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g');
  parts text[] := string_to_array(nm, ' ');
  f int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  select i into f from generate_series(0, 5) i where nm = any (private.family_names(i)) limit 1;
  if f is null and not ((array_length(parts, 1) = 2
                         or (array_length(parts, 1) = 3 and parts[3] ~ '^([2-9]|[1-9][0-9]{1,8})$'))
                        and parts[1] = any (private.name_first())
                        and parts[2] = any (private.name_second())) then
    raise exception 'not a trail name';
  end if;
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then
    raise exception 'not while walking with someone';
  end if;
  -- The lock lines up two walkers picking at the same moment, so the second gets the friendly answer;
  -- the unique index is the guarantee if anything ever writes a name another way.
  perform pg_advisory_xact_lock(hashtext('elsewhere-trail-names'));
  if exists (select 1 from public.walkers where id <> uid and name_chosen and lower(walker_name) = lower(nm)) then
    raise exception 'trail name taken';
  end if;
  begin
    update public.walkers set walker_name = nm, family = coalesce(f, family), name_chosen = true where id = uid
      returning family into f;
  exception when unique_violation then
    raise exception 'trail name taken';
  end;
  return jsonb_build_object('name', nm, 'family', f);
end;
$$;

revoke all on function public.set_trail_name(text) from public, anon;
grant execute on function public.set_trail_name(text) to authenticated;


-- ===========================================================================================
-- The rest of this migration closes the other gaps found in a full read of the schema on Dec 5.
-- Every check below was run against the live data first; only the ended_by cleanup in section 1 changes a row.
-- ===========================================================================================

-- 1. One active leg per walker, guaranteed by the database.
-- Pairing already runs one at a time (request_pair takes a single lock), but nothing in the tables
-- stopped a walker from ending up in two unfinished legs if any other path ever wrote a pair.
-- A walker can sit in column a of one pair and b of another, so two unique indexes aren't enough on
-- their own; a trigger checks both columns and takes a per-walker lock so two writes can't slip past
-- each other. A walker can never be paired with themself.
alter table public.pairs drop constraint if exists pairs_two_people;
alter table public.pairs add constraint pairs_two_people check (a is null or b is null or a <> b);

create unique index if not exists pairs_one_active_a on public.pairs (a) where ended_at is null and a is not null;
create unique index if not exists pairs_one_active_b on public.pairs (b) where ended_at is null and b is not null;

create or replace function private.guard_one_active_leg()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  w uuid;
begin
  if new.ended_at is not null then return new; end if;
  for w in select x from unnest(array[new.a, new.b]) x where x is not null order by x loop
    perform pg_advisory_xact_lock(hashtextextended('elsewhere-leg:' || w::text, 0));
  end loop;
  if exists (select 1 from public.pairs p
             where p.ended_at is null and p.id is distinct from new.id
               and (p.a in (new.a, new.b) or p.b in (new.a, new.b))) then
    raise exception 'already walking with someone';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_one_active_leg() from public, anon, authenticated;

drop trigger if exists pairs_one_active_leg on public.pairs;
create trigger pairs_one_active_leg
  before insert or update of a, b, ended_at on public.pairs
  for each row execute function private.guard_one_active_leg();

-- ended_by kept the id of a walker after they deleted their account (one finished leg holds such an id
-- today). That id is cleared, and from now on it clears on deletion, like a and b. This is the only row
-- this migration changes.
update public.pairs p set ended_by = null
  where p.ended_by is not null and not exists (select 1 from public.walkers w where w.id = p.ended_by);
alter table public.pairs drop constraint if exists pairs_ended_by_fkey;
alter table public.pairs add constraint pairs_ended_by_fkey
  foreign key (ended_by) references public.walkers (id) on delete set null;

-- 2. request_pair skips anyone in the queue who is somehow already walking with someone (so a stale
-- queue row can't make every pairing attempt fail on the guard above), and anyone either walker has
-- blocked. A past pair between the two already kept them apart; the block check doesn't depend on it.
create or replace function public.request_pair()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  other uuid;
  them public.walkers;
  me public.walkers;
  new_name text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into me from public.walkers where id = uid;
  if not found then raise exception 'no walker'; end if;
  perform pg_advisory_xact_lock(hashtext('the-long-walk-pairing'));
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then return; end if;
  select q.walker_id into other
    from public.wait_queue q
    join public.walkers w on w.id = q.walker_id
    where q.walker_id <> uid
      and not exists (
        select 1 from public.pairs p
        where (p.a = uid and p.b = q.walker_id) or (p.b = uid and p.a = q.walker_id)
      )
      and not exists (select 1 from public.pairs p where p.ended_at is null and q.walker_id in (p.a, p.b))
      and not private.blocked_between(uid, q.walker_id)
    order by (me.name_chosen and lower(w.walker_name) = lower(me.walker_name)), q.since
    limit 1;
  if other is null then
    insert into public.wait_queue (walker_id) values (uid) on conflict do nothing;
    return;
  end if;
  select * into them from public.walkers where id = other;
  if me.name_chosen then
    new_name := me.walker_name;
  else
    select n into new_name from unnest(private.family_names(them.family)) n
      where n <> them.walker_name order by random() limit 1;
    update public.walkers set walker_name = new_name, family = them.family where id = uid;
  end if;
  insert into public.pairs (a, b, a_name, b_name) values (other, uid, them.walker_name, new_name);
  delete from public.wait_queue where walker_id in (other, uid);
end;
$$;
revoke all on function public.request_pair() from public, anon;
grant execute on function public.request_pair() to authenticated;

-- 3. A deleted account never strands its Trailmate.
-- delete_my_account ends the leg first, but an account removed any other way (the Supabase dashboard,
-- an Apple or Google account revocation handled by Auth) left the partner in an unfinished leg with
-- nobody on the other end, and request_pair would never pair them again. Now the leg ends the same
-- way whichever route deletes the walker: the partner keeps the steps, exactly as a finished leg.
create or replace function private.walker_leaving()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform private.end_pair(old.id, null);
  return old;
end;
$$;
revoke all on function private.walker_leaving() from public, anon, authenticated;

drop trigger if exists walkers_end_leg_on_delete on public.walkers;
create trigger walkers_end_leg_on_delete
  before delete on public.walkers
  for each row execute function private.walker_leaving();

-- Carried steps can't go below zero.
alter table public.walkers drop constraint if exists walkers_carried_not_negative;
alter table public.walkers add constraint walkers_carried_not_negative check (carried_miles >= 0);

-- 4. Two taps at once can't beat the daily limits.
-- send_nod counted today's nods and then inserted, so two nods sent at the same instant could both see
-- four and make six. It now holds the leg's row while it counts. report_trailmate does the same per
-- walker, and blocking the same leg twice keeps the first block instead of adding a second row.
create or replace function public.send_nod(tz text default 'UTC')
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  p public.pairs;
  zone text := private.safe_zone(tz);
  today date := (now() at time zone private.safe_zone(tz))::date;
  sent int;
  last24 int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into p from public.pairs where ended_at is null and uid in (a, b) limit 1 for update;
  if not found then raise exception 'no trailmate to nod at'; end if;
  select count(*) into sent from public.nods n join public.pairs q on q.id = n.pair_id
    where ((q.a = uid and n.from_a) or (q.b = uid and not n.from_a))
      and (n.created_at at time zone zone)::date = today;
  select count(*) into last24 from public.nods n join public.pairs q on q.id = n.pair_id
    where ((q.a = uid and n.from_a) or (q.b = uid and not n.from_a))
      and n.created_at > now() - interval '24 hours';
  if sent >= 5 or last24 >= 8 then raise exception 'five nods a day'; end if;
  insert into public.nods (pair_id, from_a) values (p.id, p.a = uid);
  return jsonb_build_object('left', 4 - sent);
end;
$$;
revoke all on function public.send_nod(text) from public, anon;
grant execute on function public.send_nod(text) to authenticated;

create unique index if not exists reports_one_per_leg on public.reports (pair_id, reporter)
  where pair_id is not null and reporter is not null;
create index if not exists reports_pair on public.reports (pair_id);
create index if not exists reports_reported on public.reports (reported);

create or replace function public.report_trailmate(reason text, note text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  p public.pairs;
  partner uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if reason not in ('name', 'nods', 'underage', 'impersonation', 'other') then raise exception 'unknown reason'; end if;
  perform pg_advisory_xact_lock(hashtextextended('elsewhere-report:' || uid::text, 0));
  select * into p from public.pairs where uid in (a, b)
    and (ended_at is null or ended_at > now() - interval '7 days')
    order by (ended_at is null) desc, coalesce(ended_at, started_at) desc limit 1;
  if p.id is null then raise exception 'no trailmate to report'; end if;
  if not exists (select 1 from public.reports where pair_id = p.id and reporter = uid) then
    if (select count(*) from public.reports where reporter = uid and created_at > now() - interval '1 day') >= 5 then
      raise exception 'too many reports';
    end if;
    partner := case when p.a = uid then p.b else p.a end;
    insert into public.reports (pair_id, reporter, reported, reported_name, reason, note)
    values (p.id, uid, partner, case when p.a = uid then p.b_name else p.a_name end, reason,
            nullif(left(btrim(coalesce(note, '')), 500), ''));
  end if;
  if p.ended_at is null then perform private.end_pair(uid, null); end if;
end;
$$;
revoke all on function public.report_trailmate(text, text) from public, anon;
grant execute on function public.report_trailmate(text, text) to authenticated;

-- 5. First sign-in twice at once no longer fails one of the two calls with a duplicate-key error.
create or replace function public.ensure_walker(terms text default null, adult boolean default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  device boolean := coalesce(auth.jwt() -> 'app_metadata' ->> 'kind', '') = 'device';
  f int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.walkers where id = uid) then
    if terms is not null then
      update public.walkers set agreed_terms = left(terms, 40), agreed_at = now()
        where id = uid and agreed_terms is distinct from left(terms, 40);
    end if;
    return;
  end if;
  if not device and adult is not true then raise exception 'adults only'; end if;
  f := floor(random() * 6)::int;
  insert into public.walkers (id, walker_name, family, agreed_terms, agreed_at, adult_confirmed_at)
  values (uid, (private.family_names(f))[1 + floor(random() * 5)::int], f,
          left(terms, 40), case when terms is null then null else now() end, now())
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.ensure_walker(text, boolean) from public, anon;
grant execute on function public.ensure_walker(text, boolean) to authenticated;

-- 6. Saved postcards have a ceiling. One save was already capped at 400, but repeated saves of made-up
-- ids could grow one account without limit. The whole library is a few hundred cards; 2,000 is ample.
create or replace function public.save_postcards(cards jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  if cards is null or jsonb_typeof(cards) <> 'object' then return 0; end if;
  if (select count(*) from jsonb_object_keys(cards)) > 400 then raise exception 'too many postcards'; end if;
  insert into public.walker_postcards (walker_id, postcard_id, earned_at, walk_day, my_name, trailmate_name, inherited)
  select uid, k,
         coalesce(to_timestamp(nullif(v ->> 'at', '')::double precision / 1000.0), now()),
         nullif(v ->> 'day', '')::int,
         left(nullif(v ->> 'me', ''), 40),
         left(nullif(v ->> 'with', ''), 40),
         coalesce((v ->> 'inherited')::boolean, false)
    from jsonb_each(cards) as e(k, v)
   where k ~ '^[a-z0-9-]{1,40}$' and jsonb_typeof(v) = 'object'
     and coalesce(nullif(v ->> 'at', '')::double precision, 0) between 0 and extract(epoch from now() + interval '2 days') * 1000
  on conflict (walker_id, postcard_id) do nothing;
  get diagnostics n = row_count;
  if (select count(*) from public.walker_postcards where walker_id = uid) > 2000 then
    raise exception 'too many postcards';
  end if;
  return n;
end;
$$;
revoke all on function public.save_postcards(jsonb) from public, anon;
grant execute on function public.save_postcards(jsonb) to authenticated;

-- 7. The admin code can't be guessed by spreading tries across many accounts.
-- Each account already stopped after 5 wrong codes an hour, but a new device account is free (the join
-- function allows hundreds an hour), so the real limit was per account only. Now all wrong codes
-- together stop at 25 an hour. If that ever trips, the right code also waits out the hour.
create or replace function public.claim_admin(code text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  me public.walkers;
  ok boolean;
begin
  if uid is null then return false; end if;
  select * into me from public.walkers where id = uid for update;
  if not found then return false; end if;
  if me.admin_fails >= 5 and me.admin_fail_at > now() - interval '1 hour' then return false; end if;
  if (select coalesce(sum(admin_fails), 0) from public.walkers where admin_fail_at > now() - interval '1 hour') >= 25 then
    return false;
  end if;
  select encode(extensions.digest(coalesce(code, ''), 'sha256'), 'hex') = admin_code_hash into ok
    from private.app_settings where id = 1;
  if coalesce(ok, false) then
    update public.walkers set is_admin = true, admin_fails = 0, admin_fail_at = null where id = uid;
    return true;
  end if;
  update public.walkers
    set admin_fails = case when admin_fail_at is null or admin_fail_at < now() - interval '1 hour' then 1 else admin_fails + 1 end,
        admin_fail_at = now()
    where id = uid;
  return false;
end;
$$;
revoke all on function public.claim_admin(text) from public, anon;
grant execute on function public.claim_admin(text) to authenticated;

-- 8. The support log points at real rows, and forgets a walker who deletes their account.
alter table private.support_log drop constraint if exists support_log_pair_fkey;
alter table private.support_log add constraint support_log_pair_fkey
  foreign key (pair_id) references public.pairs (id) on delete set null;
alter table private.support_log drop constraint if exists support_log_by_walker_fkey;
alter table private.support_log add constraint support_log_by_walker_fkey
  foreign key (by_walker) references public.walkers (id) on delete set null;
alter table private.support_log drop constraint if exists support_log_by_admin_fkey;
alter table private.support_log add constraint support_log_by_admin_fkey
  foreign key (by_admin) references public.walkers (id) on delete set null;

-- 9. New tables and functions start closed.
-- Supabase's defaults give the anon and signed-in roles full access to every new table and the right
-- to call every new function. Every table here has row-level security and every function has explicit
-- grants, so nothing is open today, but one future table without RLS would be readable by anyone.
-- From now on a new table or function is reachable only where a migration grants it.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- 10. The join function keeps salted IP fingerprints "only for two days", but it purged them only on a
-- 5% chance per join, so in a quiet week they could sit far longer. A daily job now keeps the promise.
select cron.unschedule('purge-join-attempts') where exists (select 1 from cron.job where jobname = 'purge-join-attempts');
select cron.schedule('purge-join-attempts', '20 9 * * *',
  $$delete from public.join_attempts where created_at < now() - interval '2 days'$$);
