-- Elsewhere: anything a walker can do by accident, support can fix.
-- 1. Finishing a leg can be undone by the walker for ten minutes.
-- 2. After that, an admin can reconnect the pair from the Admin screen when a walker asks.
-- 3. Every undo and reconnect is logged in private.support_log.
-- 4. Walk now tables get no direct client access (only the two walkers can read their own match row).

revoke all on public.live_walks, public.live_nods from anon, authenticated;
revoke all on public.live_matches from anon;
revoke insert, update, delete, truncate, references, trigger on public.live_matches from authenticated;

-- Remember how many miles a finished leg handed to the Trailmate, so an undo can take them back.
alter table public.pairs add column if not exists carried_on_end numeric;

create or replace function private.end_pair(uid uuid, line smallint default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.pairs;
  partner uuid;
  walked numeric;
begin
  select * into p from public.pairs where ended_at is null and uid in (a, b) for update;
  if not found then return; end if;
  partner := case when p.a = uid then p.b else p.a end;
  select coalesce(sum(miles), 0) into walked
    from public.daily_miles
    where walker_id = uid and day >= (p.started_at at time zone 'UTC')::date;
  update public.pairs
    set ended_at = now(), ended_by = uid,
        parting = case when line between 0 and 3 then line else null end,
        carried_on_end = case when partner is not null then walked else null end
    where id = p.id;
  if partner is not null then
    update public.walkers set carried_miles = carried_miles + walked where id = partner;
  end if;
end;
$$;

create table if not exists private.support_log (
  id bigint generated always as identity primary key,
  action text not null,
  pair_id bigint,
  by_walker uuid,
  by_admin uuid,
  note text,
  created_at timestamptz not null default now()
);

-- Put an ended pair back together. Refuses when either walker has since been paired with someone else,
-- started a new walk, deleted their account, or when the leg ended in a report.
create or replace function private.reopen_pair(pid bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.pairs;
  stayed uuid;
begin
  select * into p from public.pairs where id = pid for update;
  if not found or p.ended_at is null then raise exception 'that leg is not finished'; end if;
  if p.a is null or p.b is null then raise exception 'one of them deleted their account'; end if;
  if exists (select 1 from public.reports r where r.pair_id = p.id) then raise exception 'that leg ended in a report'; end if;
  if exists (select 1 from public.pairs q where q.ended_at is null and (q.a in (p.a, p.b) or q.b in (p.a, p.b))) then
    raise exception 'already walking with someone else';
  end if;
  if exists (select 1 from public.walkers w where w.id in (p.a, p.b) and w.walk_started_at > p.ended_at) then
    raise exception 'started a new walk since';
  end if;
  stayed := case when p.ended_by = p.a then p.b when p.ended_by = p.b then p.a else null end;
  if stayed is not null and coalesce(p.carried_on_end, 0) > 0 then
    update public.walkers set carried_miles = greatest(0, carried_miles - p.carried_on_end) where id = stayed;
  end if;
  update public.pairs set ended_at = null, ended_by = null, parting = null, carried_on_end = null where id = p.id;
  delete from public.wait_queue where walker_id in (p.a, p.b);
end;
$$;

-- The walker who finished the leg can take it back for ten minutes.
create or replace function public.undo_finish_leg()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.pairs;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext('the-long-walk-pairing'));
  select * into p from public.pairs where ended_by = uid and ended_at is not null order by ended_at desc limit 1;
  if not found then raise exception 'nothing to undo'; end if;
  if p.ended_at < now() - interval '10 minutes' then raise exception 'too late to undo'; end if;
  perform private.reopen_pair(p.id);
  insert into private.support_log (action, pair_id, by_walker) values ('undo_finish', p.id, uid);
  return jsonb_build_object('pair', p.id);
end;
$$;

-- Admin: find a finished leg by either trail name (last 60 days).
create or replace function public.admin_find_legs(name text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.walkers where id = auth.uid() and is_admin) then raise exception 'admins only'; end if;
  if name is null or length(trim(name)) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'ended_at' desc) from (
    select jsonb_build_object(
      'id', p.id, 'a_name', p.a_name, 'b_name', p.b_name, 'started_at', p.started_at, 'ended_at', p.ended_at,
      'ended_by', case when p.ended_by = p.a then p.a_name when p.ended_by = p.b then p.b_name else null end,
      'account_deleted', p.a is null or p.b is null,
      'reported', exists (select 1 from public.reports r where r.pair_id = p.id),
      'either_paired_now', exists (select 1 from public.pairs q where q.ended_at is null and (q.a in (p.a, p.b) or q.b in (p.a, p.b)))
    ) x
    from public.pairs p
    where p.ended_at is not null and p.ended_at > now() - interval '60 days'
      and (p.a_name ilike trim(name) or p.b_name ilike trim(name))
    order by p.ended_at desc limit 20) s), '[]'::jsonb);
end;
$$;

-- Admin: reconnect a finished leg, after the walker's own ten minutes are up.
create or replace function public.admin_reconnect(pair_id bigint, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.walkers where id = auth.uid() and is_admin) then raise exception 'admins only'; end if;
  perform pg_advisory_xact_lock(hashtext('the-long-walk-pairing'));
  perform private.reopen_pair(pair_id);
  insert into private.support_log (action, pair_id, by_admin, note) values ('admin_reconnect', pair_id, auth.uid(), left(note, 500));
end;
$$;

revoke all on function public.undo_finish_leg(), public.admin_find_legs(text), public.admin_reconnect(bigint, text) from public, anon;
grant execute on function public.undo_finish_leg(), public.admin_find_legs(text), public.admin_reconnect(bigint, text) to authenticated;
revoke all on function private.reopen_pair(bigint) from public, anon, authenticated;
