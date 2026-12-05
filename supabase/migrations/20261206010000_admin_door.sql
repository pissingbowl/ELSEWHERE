-- Admin door: one dedicated admin account that the admin opens from the welcome screen with the admin code,
-- on any phone or laptop, without starting a walk of their own first.
--   * The account is a test walker (is_test) with is_admin: it pairs only with test walkers, never counts toward
--     everyone's totals, and the sandbox tools leave it out of their list and never delete it.
--   * Only the admin-door edge function can call these (service_role). Wrong codes count per salted IP fingerprint
--     (5 an hour) and toward the existing global cap of 25 wrong admin codes an hour.

alter table private.app_settings add column if not exists admin_walker uuid;

create table if not exists private.admin_door_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index if not exists admin_door_attempts_at on private.admin_door_attempts (at);
revoke all on private.admin_door_attempts from public, anon, authenticated;

-- Checks the code. Returns {ok, id}: id is the admin account's walker, when one already exists.
create or replace function public.admin_door(code text, ip_hash text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  good boolean;
  aw uuid;
begin
  perform pg_advisory_xact_lock(hashtext('elsewhere-admin-door'));
  delete from private.admin_door_attempts where at < now() - interval '1 day';
  if (select count(*) from private.admin_door_attempts a where a.ip_hash = admin_door.ip_hash and not a.ok and a.at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'limited', true);
  end if;
  if (select count(*) from private.admin_door_attempts a where not a.ok and a.at > now() - interval '1 hour')
     + (select coalesce(sum(admin_fails), 0) from public.walkers where admin_fail_at > now() - interval '1 hour') >= 25 then
    return jsonb_build_object('ok', false, 'limited', true);
  end if;
  select encode(extensions.digest(coalesce(code, ''), 'sha256'), 'hex') = s.admin_code_hash, s.admin_walker into good, aw
    from private.app_settings s where id = 1;
  insert into private.admin_door_attempts (ip_hash, ok) values (admin_door.ip_hash, coalesce(good, false));
  if not coalesce(good, false) then return jsonb_build_object('ok', false); end if;
  if aw is not null and not exists (select 1 from public.walkers where id = aw) then aw := null; end if;
  return jsonb_build_object('ok', true, 'id', aw);
end;
$$;
revoke all on function public.admin_door(text, text) from public, anon, authenticated;
grant execute on function public.admin_door(text, text) to service_role;

-- Remembers which walker is the admin account, once the edge function has made it.
create or replace function public.admin_door_keep(walker uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.walkers where id = walker and is_admin and is_test) then raise exception 'not the admin account'; end if;
  update private.app_settings set admin_walker = walker where id = 1;
end;
$$;
revoke all on function public.admin_door_keep(uuid) from public, anon, authenticated;
grant execute on function public.admin_door_keep(uuid) to service_role;

-- The sandbox list and "delete every test walker" leave the admin account alone.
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
    from public.walkers w where w.is_test and not w.is_admin), '[]'::jsonb);
end;
$$;
revoke all on function public.sandbox_walkers() from public, anon;
grant execute on function public.sandbox_walkers() to authenticated;

create or replace function public.sandbox_clear()
returns integer language plpgsql security definer set search_path to '' as $$
declare
  n int;
  t uuid;
begin
  if not private.sandbox_ok() then raise exception 'sandbox only'; end if;
  -- One at a time: the delete trigger ends each leg and credits the partner, who must still exist then.
  n := 0;
  for t in select id from public.walkers where is_test and not is_admin order by joined_at loop
    delete from auth.users where id = t;
    n := n + 1;
  end loop;
  delete from public.pairs where a is null and b is null;
  return n;
end;
$$;
revoke all on function public.sandbox_clear() from public, anon;
grant execute on function public.sandbox_clear() to authenticated;
