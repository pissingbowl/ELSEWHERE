-- Who gets paired, and who shows as quiet (Dec 6, on Charlie's "build away").
-- 1. Every walker gets last_seen_at, touched when they open the app (my_state) or log steps (log_miles).
-- 2. The line: request_pair only pairs with waiting walkers seen in the last 7 days who aren't resting.
--    Anyone past that stays in the line but is skipped, and is back in as soon as they open the app.
--    A resting walker in the line is skipped until they turn Rest off. A resting walker who asks for a pair
--    is put in the line and not paired until then.
-- 3. Dashboard only: a paired walker who isn't resting and has logged no steps in 14 days shows as quiet.
--    Nothing changes for their Trailmate, and no walker sees it.

alter table public.walkers add column if not exists last_seen_at timestamptz not null default now();
update public.walkers w set last_seen_at = greatest(w.joined_at,
  coalesce((select max(d.updated_at) from public.daily_miles d where d.walker_id = w.id), w.joined_at));

-- In the line means: seen in the last 7 days and not resting.
create or replace function private.in_line(w public.walkers)
returns boolean language sql stable set search_path to '' as $$
  select not w.resting and w.last_seen_at > now() - interval '7 days';
$$;
revoke all on function private.in_line(public.walkers) from public, anon, authenticated;

-- Touch at most once every ten minutes, so the 30-second refresh doesn't write every time.
create or replace function private.mark_seen(uid uuid)
returns void language sql volatile set search_path to '' as $$
  update public.walkers set last_seen_at = now() where id = uid and last_seen_at < now() - interval '10 minutes';
$$;
revoke all on function private.mark_seen(uuid) from public, anon, authenticated;

create or replace function public.log_miles(walk_day date, total_miles numeric)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  if walk_day < (now() at time zone 'UTC')::date - 2 or walk_day > (now() at time zone 'UTC')::date + 1 then
    raise exception 'day out of range';
  end if;
  if total_miles is null or total_miles < 0 or total_miles > 100 then raise exception 'miles out of range'; end if;
  insert into public.daily_miles (walker_id, day, miles) values (uid, walk_day, round(total_miles, 2))
  on conflict (walker_id, day) do update
    set miles = greatest(public.daily_miles.miles, excluded.miles), updated_at = now();
  perform private.mark_seen(uid);
end;
$function$;

create or replace function public.request_pair()
returns void language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
  other uuid;
  them public.walkers;
  me public.walkers;
  new_name text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform private.mark_seen(uid);
  select * into me from public.walkers where id = uid;
  if not found then raise exception 'no walker'; end if;
  perform pg_advisory_xact_lock(hashtext('the-long-walk-pairing'));
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then return; end if;
  -- Resting: keep a place in the line, pair once Rest is off.
  if me.resting then
    insert into public.wait_queue (walker_id) values (uid) on conflict do nothing;
    return;
  end if;
  select q.walker_id into other
    from public.wait_queue q
    join public.walkers w on w.id = q.walker_id
    where q.walker_id <> uid
      and w.is_test = me.is_test
      and private.in_line(w)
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
$function$;

-- my_state now also marks the walker as seen, so it is no longer STABLE.
create or replace function public.my_state(tz text default 'UTC'::text)
returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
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
  perform private.mark_seen(uid);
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

create or replace function public.admin_dashboard(include_tests boolean default false)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  res jsonb;
begin
  if uid is null or not exists (select 1 from public.walkers where id = uid and is_admin) then
    raise exception 'admin only' using errcode = '42501';
  end if;


  res := jsonb_build_object(
    'at', now(),
    'tests', include_tests,
    'glance', jsonb_build_object(
      'walkers', (select count(*) from (select id from public.walkers where include_tests or not is_test) ok),
      'new_week', (select count(*) from public.walkers w join (select id from public.walkers where include_tests or not is_test) ok using (id) where w.joined_at >= now() - interval '7 days'),
      'walked_today', (select count(distinct d.walker_id) from public.daily_miles d join (select id from public.walkers where include_tests or not is_test) x on x.id = d.walker_id
                       where d.day = today and d.miles > 0),
      'miles_today', (select coalesce(sum(d.miles), 0) from public.daily_miles d join (select id from public.walkers where include_tests or not is_test) x on x.id = d.walker_id where d.day = today),
      'miles_total', (select coalesce(sum(d.miles), 0) from public.daily_miles d join (select id from public.walkers where include_tests or not is_test) x on x.id = d.walker_id),
      'waiting', (select count(*) from public.wait_queue q join (select id from public.walkers where include_tests or not is_test) x on x.id = q.walker_id),
      'resting', (select count(*) from public.walkers w join (select id from public.walkers where include_tests or not is_test) ok using (id) where w.resting),
      'active_legs', (select count(*) from public.pairs p where p.ended_at is null
                      and exists (select 1 from (select id from public.walkers where include_tests or not is_test) x where x.id in (p.a, p.b))),
      'finished_legs', (select count(*) from public.pairs p where p.ended_at is not null
                        and exists (select 1 from (select id from public.walkers where include_tests or not is_test) x where x.id in (p.a, p.b))),
      'nods', (select count(*) from public.nods n join public.pairs p on p.id = n.pair_id
               where exists (select 1 from (select id from public.walkers where include_tests or not is_test) x where x.id in (p.a, p.b))),
      'postcards', (select count(*) from public.walker_postcards c join (select id from public.walkers where include_tests or not is_test) x on x.id = c.walker_id),
      'open_blocks', (select count(*) from public.reports r where r.status = 'open'),
      'quiet', (select count(*) from public.walkers w join (select id from public.walkers where include_tests or not is_test) ok using (id)
                where (not w.resting and exists (select 1 from public.pairs p where p.ended_at is null and w.id in (p.a, p.b))
                 and coalesce((select max(d.day) from public.daily_miles d where d.walker_id = w.id and d.miles > 0),
                              (w.joined_at at time zone 'UTC')::date) < today - 14)),
      'held', (select count(*) from public.wait_queue q join public.walkers w on w.id = q.walker_id
               join (select id from public.walkers where include_tests or not is_test) x on x.id = q.walker_id
               where not private.in_line(w))
    ),
    'walkers', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.last_walked desc nulls last, t.joined_at desc)
      from (
        select w.walker_name as name, w.joined_at, w.resting, w.is_test as test, w.is_admin as admin,
               w.count_solo as solo, w.last_seen_at as last_seen,
               (not w.resting and exists (select 1 from public.pairs p where p.ended_at is null and w.id in (p.a, p.b))
                 and coalesce((select max(d.day) from public.daily_miles d where d.walker_id = w.id and d.miles > 0),
                              (w.joined_at at time zone 'UTC')::date) < today - 14) as quiet,
               exists (select 1 from public.wait_queue q where q.walker_id = w.id) as waiting,
               (select coalesce(sum(d.miles), 0) from public.daily_miles d where d.walker_id = w.id) as miles,
               (select coalesce(sum(d.miles), 0) from public.daily_miles d where d.walker_id = w.id
                  and d.day >= (w.walk_started_at at time zone 'UTC')::date) as miles_walk,
               (select count(*) from public.daily_miles d where d.walker_id = w.id and d.miles > 0) as days,
               (select max(d.day) from public.daily_miles d where d.walker_id = w.id and d.miles > 0) as last_walked,
               (select case when p.a = w.id then p.b_name else p.a_name end from public.pairs p
                 where p.ended_at is null and w.id in (p.a, p.b) order by p.started_at desc limit 1) as trailmate,
               (select count(*) from public.pairs p where w.id in (p.a, p.b)) as legs,
               (select count(*) from public.walker_postcards c where c.walker_id = w.id) as postcards
        from public.walkers w join (select id from public.walkers where include_tests or not is_test) ok using (id)
        order by w.joined_at desc limit 500
      ) t), '[]'::jsonb),
    'legs', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.active desc, coalesce(t.ended_at, t.started_at) desc)
      from (
        select p.a_name, p.b_name, p.started_at, p.ended_at, p.ended_at is null as active,
               case when p.ended_by is null then null when p.ended_by = p.a then p.a_name
                    when p.ended_by = p.b then p.b_name else 'support' end as ended_by,
               p.parting is not null as parting,
               (select count(*) from public.nods n where n.pair_id = p.id) as nods,
               exists (select 1 from public.reports r where r.pair_id = p.id) as blocked,
               (select coalesce(sum(d.miles), 0) from public.daily_miles d
                 where d.walker_id in (p.a, p.b)
                   and d.day >= coalesce(private.count_from(d.walker_id, p.started_at, 'UTC'), (p.started_at at time zone 'UTC')::date)
                   and (p.ended_at is null or d.day <= (p.ended_at at time zone 'UTC')::date)) as miles
        from public.pairs p
        where exists (select 1 from (select id from public.walkers where include_tests or not is_test) x where x.id in (p.a, p.b))
        order by p.ended_at is null desc, coalesce(p.ended_at, p.started_at) desc limit 200
      ) t), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day, 'miles', coalesce(m.miles, 0), 'walkers', coalesce(m.walkers, 0),
                                          'joined', coalesce(j.joined, 0)) order by g.day)
      from (select generate_series(today - 29, today, interval '1 day')::date as day) g
      left join (select d.day, sum(d.miles) as miles, count(distinct d.walker_id) filter (where d.miles > 0) as walkers
                 from public.daily_miles d join (select id from public.walkers where include_tests or not is_test) x on x.id = d.walker_id where d.day >= today - 29 group by d.day) m on m.day = g.day
      left join (select (w.joined_at at time zone 'UTC')::date as day, count(*) as joined
                 from public.walkers w join (select id from public.walkers where include_tests or not is_test) ok using (id) where w.joined_at >= now() - interval '31 days' group by 1) j on j.day = g.day
    ), '[]'::jsonb),
    'postcards', coalesce((
      select jsonb_object_agg(t.postcard_id, t.n) from (
        select c.postcard_id, count(*) as n from public.walker_postcards c join (select id from public.walkers where include_tests or not is_test) x on x.id = c.walker_id group by c.postcard_id
      ) t), '{}'::jsonb),
    'waiting', coalesce((
      select jsonb_agg(jsonb_build_object('name', w.walker_name, 'since', q.since, 'last_seen', w.last_seen_at,
                                          'held', not private.in_line(w), 'resting', w.resting) order by q.since)
      from public.wait_queue q join public.walkers w on w.id = q.walker_id join (select id from public.walkers where include_tests or not is_test) x on x.id = q.walker_id
    ), '[]'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('at', r.created_at, 'name', r.reported_name, 'note', r.note, 'status', r.status,
                                          'reviewed_at', r.reviewed_at) order by r.created_at desc)
      from (select * from public.reports order by created_at desc limit 50) r
    ), '[]'::jsonb),
    'support', coalesce((
      select jsonb_agg(jsonb_build_object('at', s.created_at, 'action', s.action, 'note', s.note) order by s.created_at desc)
      from (select * from private.support_log order by created_at desc limit 50) s
    ), '[]'::jsonb)
  );
  return res;
end;
$$;

revoke all on function public.admin_dashboard(boolean) from public, anon;
grant execute on function public.admin_dashboard(boolean) to authenticated;
