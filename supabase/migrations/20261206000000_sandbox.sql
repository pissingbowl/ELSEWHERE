-- Sandbox: test walkers for trying the real app on the real server.
-- A test walker is an ordinary account in every way but one flag, walkers.is_test, which only the
-- sandbox-walker edge function sets (as it creates the walker). Nobody can change the flag afterwards:
-- app users have no direct write access to walkers.
--   * Test walkers pair only with test walkers, and real walkers only with real ones.
--   * Test walkers never count toward everyone's total or the walker count.
--   * sandbox_pass_days moves every test walker's dates back, as if days had passed. Real walkers are untouched.
--   * sandbox_clear deletes every test walker. Their legs end the usual way, through the delete trigger.
-- Only an admin, or a test walker (so the admin can keep using these while acting as one), can call the sandbox functions.

alter table public.walkers add column if not exists is_test boolean not null default false;
create index if not exists walkers_test on public.walkers (id) where is_test;

-- Pairing: the same as before, plus "only with your own kind".
create or replace function public.request_pair()
returns void language plpgsql security definer set search_path to '' as $$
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
      and w.is_test = me.is_test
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

-- Everyone's total leaves test walkers out.
create or replace function public.community_totals()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'miles', coalesce((select sum(d.miles) from public.daily_miles d join public.walkers w on w.id = d.walker_id where not w.is_test), 0),
    'walkers', (select count(*) from public.walkers where not is_test),
    'today', (select count(distinct d.walker_id) from public.daily_miles d join public.walkers w on w.id = d.walker_id
              where not w.is_test and d.day = (now() at time zone 'UTC')::date and d.miles > 0)
  );
$$;
grant execute on function public.community_totals() to anon, authenticated;

-- Reports say when they came from a test walker, so the admin queue can mark them.
create or replace function public.admin_reports(include_closed boolean default false)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.walkers where id = auth.uid() and is_admin) then raise exception 'admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'note', r.note, 'status', r.status, 'created_at', r.created_at,
           'reported_name', r.reported_name, 'reported_still_here', r.reported is not null,
           'reports_against_them', (select count(*) from public.reports x where x.reported = r.reported and r.reported is not null),
           'test', exists (select 1 from public.walkers t where t.id = r.reporter and t.is_test))
           order by r.created_at desc)
         from public.reports r where include_closed or r.status = 'open'), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

create or replace function private.sandbox_ok()
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.walkers where id = auth.uid() and (is_admin or is_test));
$$;
revoke all on function private.sandbox_ok() from public, anon, authenticated;

-- Every test walker, for the sandbox panel.
create or replace function public.sandbox_walkers()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.sandbox_ok() then raise exception 'sandbox only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'name', w.walker_name, 'resting', w.resting, 'joined_at', w.joined_at,
      'waiting', exists (select 1 from public.wait_queue q where q.walker_id = w.id),
      'partner', (select case when p.a = w.id then p.b_name else p.a_name end from public.pairs p
                  where p.ended_at is null and w.id in (p.a, p.b) limit 1),
      'miles', coalesce((select sum(d.miles) from public.daily_miles d where d.walker_id = w.id
                         and d.day >= (w.walk_started_at at time zone 'UTC')::date - 1), 0))
      order by w.joined_at)
    from public.walkers w where w.is_test), '[]'::jsonb);
end;
$$;
revoke all on function public.sandbox_walkers() from public, anon;
grant execute on function public.sandbox_walkers() to authenticated;

-- "Days pass" for test walkers: every date they have moves back, so today becomes yesterday.
create or replace function public.sandbox_pass_days(days integer default 1)
returns void language plpgsql security definer set search_path to '' as $$
declare
  d interval;
  rows jsonb;
begin
  if not private.sandbox_ok() then raise exception 'sandbox only'; end if;
  if days is null or days < 1 or days > 30 then raise exception 'days out of range'; end if;
  d := make_interval(days => days);
  perform pg_advisory_xact_lock(hashtext('elsewhere-sandbox'));
  -- Daily miles are keyed by day, so they move by being taken out and put back a day earlier.
  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) into rows
    from public.daily_miles m join public.walkers w on w.id = m.walker_id where w.is_test;
  delete from public.daily_miles m using public.walkers w where w.id = m.walker_id and w.is_test;
  insert into public.daily_miles (walker_id, day, miles, updated_at)
    select (r ->> 'walker_id')::uuid, (r ->> 'day')::date - days, (r ->> 'miles')::numeric, (r ->> 'updated_at')::timestamptz - d
    from jsonb_array_elements(rows) r;
  update public.walkers set joined_at = joined_at - d, walk_started_at = walk_started_at - d where is_test;
  update public.wait_queue q set since = q.since - d from public.walkers w where w.id = q.walker_id and w.is_test;
  update public.walker_postcards c set earned_at = c.earned_at - d, saved_at = c.saved_at - d
    from public.walkers w where w.id = c.walker_id and w.is_test;
  -- Legs between test walkers (or a test walker and a deleted one). A leg with a real walker can't exist.
  create temp table if not exists sandbox_legs (id bigint primary key) on commit drop;
  delete from pg_temp.sandbox_legs;
  insert into pg_temp.sandbox_legs
    select p.id from public.pairs p
    where exists (select 1 from public.walkers w where w.is_test and w.id in (p.a, p.b))
      and not exists (select 1 from public.walkers w where not w.is_test and w.id in (p.a, p.b));
  update public.pairs p set started_at = p.started_at - d, ended_at = p.ended_at - d
    where p.id in (select id from pg_temp.sandbox_legs);
  update public.nods n set created_at = n.created_at - d where n.pair_id in (select id from pg_temp.sandbox_legs);
  update public.reports r set created_at = r.created_at - d where r.pair_id in (select id from pg_temp.sandbox_legs);
end;
$$;
revoke all on function public.sandbox_pass_days(integer) from public, anon;
grant execute on function public.sandbox_pass_days(integer) to authenticated;

-- Deletes every test walker. Their legs end through the delete trigger, and legs left with nobody go too.
create or replace function public.sandbox_clear()
returns integer language plpgsql security definer set search_path to '' as $$
declare
  n int;
  t uuid;
begin
  if not private.sandbox_ok() then raise exception 'sandbox only'; end if;
  -- One at a time: the delete trigger ends each leg and credits the partner, who must still exist then.
  n := 0;
  for t in select id from public.walkers where is_test order by joined_at loop
    delete from auth.users where id = t;
    n := n + 1;
  end loop;
  delete from public.pairs where a is null and b is null;
  return n;
end;
$$;
revoke all on function public.sandbox_clear() from public, anon;
grant execute on function public.sandbox_clear() to authenticated;
