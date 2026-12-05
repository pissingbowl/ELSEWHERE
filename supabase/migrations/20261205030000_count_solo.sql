-- Walkers waiting for a Trailmate choose whether the miles they walk before pairing count.
-- count_solo = true (the default, and how the app already behaved): those miles fill the cabinet
-- and carry into the walk together. false: the cabinet starts when the pair does.
-- my_state now gives each Trailmate the same total: a partner's days start where that partner's
-- own count starts, so solo miles show on both phones instead of only the walker's own.
-- Applied Dec 5, 2026 on Charlie's word ("All of it live").

alter table public.walkers add column if not exists count_solo boolean not null default true;

create or replace function public.set_count_solo(on_solo boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  -- The choice is made while waiting; once paired, the pair's total stays as it is.
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then return; end if;
  update public.walkers set count_solo = coalesce(on_solo, true) where id = uid;
end; $$;
revoke all on function public.set_count_solo(boolean) from public, anon;
grant execute on function public.set_count_solo(boolean) to authenticated;

-- The day a walker's miles start counting toward their current pair.
create or replace function private.count_from(w uuid, pair_started timestamptz, zone text)
returns date language sql stable security definer set search_path to '' as $$
  select case when coalesce(x.count_solo, true)
    then (greatest(x.walk_started_at,
                   coalesce((select max(q.ended_at) from public.pairs q
                             where w in (q.a, q.b) and q.ended_at is not null and q.ended_at <= pair_started),
                            x.walk_started_at)) at time zone zone)::date
    else (pair_started at time zone zone)::date end
  from public.walkers x where x.id = w;
$$;
revoke all on function private.count_from(uuid, timestamptz, text) from public, anon, authenticated;

create or replace function public.my_state(tz text default 'UTC'::text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
  me public.walkers;
  p public.pairs;
  lp public.pairs;
  mine_a boolean;
  partner uuid;
  zone text := private.safe_zone(tz);
  today date := (now() at time zone private.safe_zone(tz))::date;
  res jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into me from public.walkers where id = uid;
  if not found then return jsonb_build_object('walker', null); end if;
  res := jsonb_build_object(
    'walker', jsonb_build_object('name', me.walker_name, 'family', me.family, 'admin', me.is_admin,
                                 'resting', me.resting, 'carried', me.carried_miles, 'joined_at', me.joined_at,
                                 'walk_started_at', me.walk_started_at, 'count_solo', me.count_solo),
    'waiting', exists (select 1 from public.wait_queue where walker_id = uid),
    'my_days', coalesce((select jsonb_object_agg(d.day::text, d.miles) from public.daily_miles d
                         where d.walker_id = uid and d.day >= (me.walk_started_at at time zone zone)::date - 1), '{}'::jsonb),
    'sent_today', (select count(*) from public.nods n join public.pairs q on q.id = n.pair_id
                   where ((q.a = uid and n.from_a) or (q.b = uid and not n.from_a))
                     and (n.created_at at time zone zone)::date = today)
  );
  select * into p from public.pairs where ended_at is null and uid in (a, b) order by started_at desc limit 1;
  if p.id is not null then
    mine_a := (p.a = uid);
    partner := case when mine_a then p.b else p.a end;
    res := res || jsonb_build_object('pair', jsonb_build_object(
      'id', p.id,
      'me_a', mine_a,
      'started_at', p.started_at,
      'my_name', case when mine_a then p.a_name else p.b_name end,
      'partner_name', case when mine_a then p.b_name else p.a_name end,
      'partner_resting', coalesce((select resting from public.walkers where id = partner), false),
      'partner_days', coalesce((select jsonb_object_agg(d.day::text, d.miles) from public.daily_miles d
                                where d.walker_id = partner
                                  and d.day >= coalesce(private.count_from(partner, p.started_at, zone),
                                                        (p.started_at at time zone zone)::date)), '{}'::jsonb),
      'nods', coalesce((select jsonb_agg(jsonb_build_object('mine', x.from_a = mine_a, 'at', x.created_at) order by x.created_at desc)
                        from (select from_a, created_at from public.nods where pair_id = p.id order by created_at desc limit 60) x), '[]'::jsonb)
    ));
  else
    select * into lp from public.pairs where uid in (a, b) and ended_at is not null order by ended_at desc limit 1;
    if lp.id is not null then
      res := res || jsonb_build_object('last_pair', jsonb_build_object(
        'partner_name', case when lp.a = uid then lp.b_name else lp.a_name end,
        'ended_at', lp.ended_at,
        'by_me', lp.ended_by = uid,
        'parting', case when lp.ended_by = uid then null else lp.parting end));
    end if;
  end if;
  return res;
end;
$function$;
