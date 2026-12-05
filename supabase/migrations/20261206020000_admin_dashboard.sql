-- Admin dashboard: one read-only call that only the admin account can make.
-- It returns counts and trail names, never emails or sign-in details.
-- Test walkers (and the admin account, which is marked test) are left out unless asked for.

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
      'open_blocks', (select count(*) from public.reports r where r.status = 'open')
    ),
    'walkers', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.last_walked desc nulls last, t.joined_at desc)
      from (
        select w.walker_name as name, w.joined_at, w.resting, w.is_test as test, w.is_admin as admin,
               w.count_solo as solo,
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
      select jsonb_agg(jsonb_build_object('name', w.walker_name, 'since', q.since) order by q.since)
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
