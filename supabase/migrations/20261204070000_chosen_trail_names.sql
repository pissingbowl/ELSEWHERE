-- Trail names a walker chooses (from the short quiz, or a random draw they accept).
-- Names still come only from the fixed family lists, so nobody can type a name of their own.
alter table public.walkers add column if not exists name_chosen boolean not null default false;

create or replace function public.set_trail_name(name text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  f int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  select i into f from generate_series(0, 5) i where name = any (private.family_names(i)) limit 1;
  if f is null then raise exception 'not a trail name'; end if;
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then
    raise exception 'not while walking with someone';
  end if;
  update public.walkers set walker_name = name, family = f, name_chosen = true where id = uid;
  return jsonb_build_object('name', name, 'family', f);
end;
$$;
revoke all on function public.set_trail_name(text) from public, anon;
grant execute on function public.set_trail_name(text) to authenticated;

-- Pairing keeps a chosen name. Only a name the app drew at random is changed to match the Trailmate's family,
-- and a chosen name changes only when both walkers chose the same one.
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
    where q.walker_id <> uid
      and not exists (
        select 1 from public.pairs p
        where (p.a = uid and p.b = q.walker_id) or (p.b = uid and p.a = q.walker_id)
      )
    order by q.since
    limit 1;
  if other is null then
    insert into public.wait_queue (walker_id) values (uid) on conflict do nothing;
    return;
  end if;
  select * into them from public.walkers where id = other;
  if me.name_chosen and me.walker_name <> them.walker_name then
    new_name := me.walker_name;
  elsif me.name_chosen then
    select n into new_name from unnest(private.family_names(me.family)) n
      where n <> them.walker_name order by random() limit 1;
    update public.walkers set walker_name = new_name where id = uid;
  else
    select n into new_name from unnest(private.family_names(them.family)) n
      where n <> them.walker_name order by random() limit 1;
    update public.walkers set walker_name = new_name, family = them.family where id = uid;
  end if;
  insert into public.pairs (a, b, a_name, b_name) values (other, uid, them.walker_name, new_name);
  delete from public.wait_queue where walker_id in (other, uid);
end;
$$;

-- A new walk keeps a chosen name; a drawn one is drawn again.
create or replace function public.start_new_walk()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  f int := floor(random() * 6)::int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then
    raise exception 'still walking with a trailmate';
  end if;
  update public.walkers set carried_miles = 0, walk_started_at = now(), resting = false,
    family = case when name_chosen then family else f end,
    walker_name = case when name_chosen then walker_name else (private.family_names(f))[1 + floor(random() * 5)::int] end
    where id = uid;
  perform public.request_pair();
end;
$$;
