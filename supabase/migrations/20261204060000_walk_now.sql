-- Elsewhere: Walk now, for real.
-- Tap Walk now and you're paired with whoever else is out walking this minute: your Trailmate first if
-- they're out, then a stranger. Each side sends a heartbeat with its step count every few seconds; the
-- pair's row in live_matches carries both counts and both nod counts, and Realtime delivers each update to
-- the two walkers. When nobody is out, the app plays a walk someone chose to share, labeled as a recording,
-- and keeps looking for a live walker in the background.
-- Nothing here reads location. The old app (the-long-walk-mocha) never calls these functions.

-- 1. One row per walk someone starts with Walk now.
create table if not exists public.live_walks (
  id bigint generated always as identity primary key,
  walker_id uuid not null references public.walkers(id) on delete cascade,
  name text not null,
  zone text not null default 'UTC',
  started_at timestamptz not null default now(),
  beat_at timestamptz not null default now(),
  steps int not null default 0 check (steps >= 0),
  trace int[] not null default '{}',         -- cumulative steps, one sample per minute
  nod_steps int[] not null default '{}',     -- your step count each time you nodded
  match_id bigint,
  ended_at timestamptz,
  shared_at timestamptz,                     -- set when you share the walk for others to walk with
  nods_back int not null default 0           -- nods people sent while walking with your shared walk
);
create unique index if not exists live_walks_one_open on public.live_walks (walker_id) where ended_at is null;
create index if not exists live_walks_open_beat on public.live_walks (beat_at) where ended_at is null and match_id is null;
create index if not exists live_walks_shared on public.live_walks (shared_at) where shared_at is not null;
alter table public.live_walks enable row level security;

-- 2. One row per pair walking live together. a and b are the two walkers.
create table if not exists public.live_matches (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('elsewhere', 'stranger')),
  a uuid not null references public.walkers(id) on delete cascade,
  b uuid not null references public.walkers(id) on delete cascade,
  a_walk bigint not null references public.live_walks(id) on delete cascade,
  b_walk bigint not null references public.live_walks(id) on delete cascade,
  a_name text not null,
  b_name text not null,
  a_steps int not null default 0,
  b_steps int not null default 0,
  a_nods smallint not null default 0,
  b_nods smallint not null default 0,
  a_beat timestamptz not null default now(),
  b_beat timestamptz not null default now(),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid
);
create index if not exists live_matches_a on public.live_matches (a);
create index if not exists live_matches_b on public.live_matches (b);
alter table public.live_matches enable row level security;
-- The two walkers can read their own match row; that's what lets Realtime deliver its updates to them.
drop policy if exists "live_matches: the two walkers can read" on public.live_matches;
create policy "live_matches: the two walkers can read" on public.live_matches
  for select to authenticated using ((select auth.uid()) in (a, b));
grant select on public.live_matches to authenticated;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_matches') then
    alter publication supabase_realtime add table public.live_matches;
  end if;
end $$;

-- 3. Every nod sent on a walk, so the five-a-day limit counts them.
create table if not exists public.live_nods (
  id bigint generated always as identity primary key,
  sender uuid not null references public.walkers(id) on delete cascade,
  match_id bigint references public.live_matches(id) on delete cascade,
  recording_id bigint references public.live_walks(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists live_nods_sender on public.live_nods (sender, created_at);
alter table public.live_nods enable row level security;

-- 4. Helpers.
-- Nods you've sent today, Trailmate nods and walk nods together.
create or replace function private.nods_sent_today(uid uuid, zone text)
returns int language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.nods n join public.pairs q on q.id = n.pair_id
           where ((q.a = uid and n.from_a) or (q.b = uid and not n.from_a))
             and (n.created_at at time zone zone)::date = (now() at time zone zone)::date)::int
       + (select count(*) from public.live_nods l
           where l.sender = uid and (l.created_at at time zone zone)::date = (now() at time zone zone)::date)::int;
$$;

-- Two walkers who must never be put together: either reported the other.
create or replace function private.blocked_between(x uuid, y uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reports r
                 where (r.reporter = x and r.reported = y) or (r.reporter = y and r.reported = x));
$$;

-- Pair my open walk with someone who's out, if anyone is. Caller holds the walk-now lock.
create or replace function private.walk_now_match(uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mine public.live_walks;
  them public.live_walks;
  mate uuid;
  k text;
  mid bigint;
begin
  select * into mine from public.live_walks where walker_id = uid and ended_at is null;
  if not found or mine.match_id is not null then return; end if;
  select case when p.a = uid then p.b else p.a end into mate
    from public.pairs p where p.ended_at is null and uid in (p.a, p.b) limit 1;
  -- Your Trailmate first, if they're out.
  if mate is not null then
    select * into them from public.live_walks w
      where w.walker_id = mate and w.ended_at is null and w.match_id is null and w.beat_at > now() - interval '45 seconds';
    if found then k := 'elsewhere'; end if;
  end if;
  -- Otherwise the stranger who has waited longest, never someone you've walked with live before or
  -- either of you reported.
  if k is null then
    select w.* into them from public.live_walks w
      where w.ended_at is null and w.match_id is null and w.walker_id <> uid
        and w.beat_at > now() - interval '45 seconds'
        and not private.blocked_between(uid, w.walker_id)
        and not exists (select 1 from public.live_matches m
                        where m.kind = 'stranger' and ((m.a = uid and m.b = w.walker_id) or (m.b = uid and m.a = w.walker_id)))
      order by w.started_at
      limit 1;
    if found then k := 'stranger'; end if;
  end if;
  if k is null then return; end if;
  insert into public.live_matches (kind, a, b, a_walk, b_walk, a_name, b_name, a_steps, b_steps)
    values (k, them.walker_id, uid, them.id, mine.id, them.name, mine.name, them.steps, mine.steps)
    returning id into mid;
  update public.live_walks set match_id = mid where id in (mine.id, them.id);
end;
$$;

-- What the app needs to draw the walk.
create or replace function private.walk_now_view(uid uuid, zone text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  w public.live_walks;
  m public.live_matches;
  me_a boolean;
begin
  select * into w from public.live_walks where walker_id = uid and ended_at is null;
  if not found then return jsonb_build_object('walk', null); end if;
  if w.match_id is not null then select * into m from public.live_matches where id = w.match_id; end if;
  me_a := m.a = uid;
  return jsonb_build_object(
    'walk', w.id,
    'steps', w.steps,
    'out', (select count(*) from public.live_walks o where o.ended_at is null and o.beat_at > now() - interval '45 seconds'),
    'sent_today', private.nods_sent_today(uid, zone),
    'match', case when m.id is null then null else jsonb_build_object(
      'id', m.id, 'kind', m.kind, 'started_at', m.started_at, 'ended_at', m.ended_at,
      'ended_by_them', m.ended_by is not null and m.ended_by <> uid,
      'name', case when me_a then m.b_name else m.a_name end,
      'their_steps', case when me_a then m.b_steps else m.a_steps end,
      'their_nods', case when me_a then m.b_nods else m.a_nods end,
      'my_nods', case when me_a then m.a_nods else m.b_nods end,
      'their_beat', case when me_a then m.b_beat else m.a_beat end,
      'me_a', me_a) end);
end;
$$;

-- 5. What the app calls.

-- Start a walk. Ends any walk this account left open, then pairs you if anyone is out.
create or replace function public.walk_now_start(tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me public.walkers;
  zone text := private.safe_zone(tz);
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into me from public.walkers where id = uid;
  if not found then raise exception 'no walker'; end if;
  if (select count(*) from public.live_walks where walker_id = uid and started_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many walks';
  end if;
  perform pg_advisory_xact_lock(hashtext('elsewhere-walk-now'));
  update public.live_matches set ended_at = now(), ended_by = uid where ended_at is null and uid in (a, b);
  update public.live_walks set ended_at = now() where walker_id = uid and ended_at is null;
  insert into public.live_walks (walker_id, name, zone) values (uid, me.walker_name, zone);
  perform private.walk_now_match(uid);
  return private.walk_now_view(uid, zone);
end;
$$;

-- Heartbeat: send your step count, get theirs. Also pairs you if you're still looking.
create or replace function public.walk_now_beat(steps int, tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  zone text := private.safe_zone(tz);
  w public.live_walks;
  m public.live_matches;
  cap int;
  s int;
  mins int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into w from public.live_walks where walker_id = uid and ended_at is null;
  if not found then return jsonb_build_object('walk', null); end if;
  -- No more than four steps a second since the walk began.
  cap := ceil(extract(epoch from now() - w.started_at) * 4)::int + 20;
  s := least(greatest(coalesce(steps, 0), w.steps), cap);
  mins := floor(extract(epoch from now() - w.started_at) / 60)::int;
  update public.live_walks set steps = s, beat_at = now(),
    trace = case when cardinality(trace) < least(mins, 240) then trace || array_fill(s, array[least(mins, 240) - cardinality(trace)]) else trace end
    where id = w.id;
  if w.match_id is not null then
    select * into m from public.live_matches where id = w.match_id;
    if m.ended_at is null then
      if m.a = uid then update public.live_matches set a_steps = s, a_beat = now() where id = m.id;
      else update public.live_matches set b_steps = s, b_beat = now() where id = m.id; end if;
      -- Their phone went quiet for two minutes: end the pairing so you can be paired again.
      if (case when m.a = uid then m.b_beat else m.a_beat end) < now() - interval '2 minutes' then
        update public.live_matches set ended_at = now() where id = m.id;
      end if;
    end if;
  else
    perform pg_advisory_xact_lock(hashtext('elsewhere-walk-now'));
    perform private.walk_now_match(uid);
  end if;
  return private.walk_now_view(uid, zone);
end;
$$;

-- Your walk partner left: look for someone new without ending your walk.
create or replace function public.walk_now_rematch(tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  zone text := private.safe_zone(tz);
  w public.live_walks;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into w from public.live_walks where walker_id = uid and ended_at is null;
  if not found then return jsonb_build_object('walk', null); end if;
  perform pg_advisory_xact_lock(hashtext('elsewhere-walk-now'));
  if w.match_id is not null and exists (select 1 from public.live_matches where id = w.match_id and ended_at is not null) then
    update public.live_walks set match_id = null where id = w.id;
  end if;
  perform private.walk_now_match(uid);
  return private.walk_now_view(uid, zone);
end;
$$;

-- A nod on a walk. With your Trailmate it's an ordinary Trailmate nod too, so it shows in your history.
-- With a recorded walk, it goes back to the person who shared it.
create or replace function public.walk_now_nod(recording bigint default null, tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  zone text := private.safe_zone(tz);
  w public.live_walks;
  m public.live_matches;
  p public.pairs;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into w from public.live_walks where walker_id = uid and ended_at is null;
  if not found then raise exception 'no walk'; end if;
  if private.nods_sent_today(uid, zone) >= 5 then raise exception 'five nods a day'; end if;
  if w.match_id is not null then select * into m from public.live_matches where id = w.match_id and ended_at is null; end if;
  if m.id is not null then
    if m.kind = 'elsewhere' then
      select * into p from public.pairs where ended_at is null and uid in (a, b) and (case when a = uid then b else a end) = (case when m.a = uid then m.b else m.a end);
      if p.id is not null then insert into public.nods (pair_id, from_a) values (p.id, p.a = uid);
      else insert into public.live_nods (sender, match_id) values (uid, m.id); end if;
    else
      insert into public.live_nods (sender, match_id) values (uid, m.id);
    end if;
    if m.a = uid then update public.live_matches set a_nods = a_nods + 1 where id = m.id;
    else update public.live_matches set b_nods = b_nods + 1 where id = m.id; end if;
  elsif recording is not null then
    if not exists (select 1 from public.live_walks r where r.id = recording and r.shared_at is not null and r.walker_id <> uid) then
      raise exception 'no such walk';
    end if;
    insert into public.live_nods (sender, recording_id) values (uid, recording);
    update public.live_walks set nods_back = nods_back + 1 where id = recording;
  else
    raise exception 'nobody to nod at';
  end if;
  update public.live_walks set nod_steps = nod_steps || steps where id = w.id and cardinality(nod_steps) < 50;
  return private.walk_now_view(uid, zone);
end;
$$;

-- A shared walk to keep you company when nobody's out. Never yours, never from someone either of you
-- reported. Returns null when there isn't one.
create or replace function public.walk_now_recorded(tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  zone text := private.safe_zone(tz);
  r public.live_walks;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into r from public.live_walks x
    where x.shared_at is not null and x.walker_id <> uid and cardinality(x.trace) >= 3
      and not private.blocked_between(uid, x.walker_id)
    order by random() limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'id', r.id, 'name', r.name,
    'when', 'on a ' || trim(to_char(r.started_at at time zone r.zone, 'FMDay')) || ' at '
            || lower(to_char(r.started_at at time zone r.zone, 'FMHH12:MI a.m.')),
    'trace', to_jsonb(r.trace), 'nods', to_jsonb(r.nod_steps), 'steps', r.steps);
end;
$$;

-- End your walk. Your partner sees that you stopped.
create or replace function public.walk_now_end(steps int default null, tz text default 'UTC')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  w public.live_walks;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if steps is not null then perform public.walk_now_beat(steps, tz); end if;
  select * into w from public.live_walks where walker_id = uid and ended_at is null;
  if not found then return null; end if;
  update public.live_walks set ended_at = now() where id = w.id;
  update public.live_matches set ended_at = now(), ended_by = uid where id = w.match_id and ended_at is null;
  return jsonb_build_object('walk', w.id);
end;
$$;

-- Share your last walk (or stop sharing it) so someone can walk with it when nobody's out.
create or replace function public.walk_now_share(walk bigint, share boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.live_walks set shared_at = case when share then now() else null end
    where id = walk and walker_id = auth.uid() and ended_at is not null;
end;
$$;

-- How many people are out walking right now, and nods that came back to your shared walks.
create or replace function public.walk_now_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'out', (select count(*) from public.live_walks o where o.ended_at is null and o.beat_at > now() - interval '45 seconds'),
    'nods_back', (select coalesce(sum(nods_back), 0) from public.live_walks where walker_id = (select auth.uid())));
$$;

-- 6. Download my data includes your walks.
create or replace function public.my_data()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
                       'email', case when u.email like '%@walkers.elsewhere.invalid' then null else u.email end,
                       'sign_in_methods', coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))
                from auth.users u where u.id = uid),
    'walker', (select jsonb_build_object(
                 'walker_name', w.walker_name, 'family', w.family, 'resting', w.resting,
                 'carried_miles', w.carried_miles, 'joined_at', w.joined_at, 'walk_started_at', w.walk_started_at,
                 'is_admin', w.is_admin, 'agreed_terms', w.agreed_terms, 'agreed_at', w.agreed_at,
                 'adult_confirmed_at', w.adult_confirmed_at)
               from public.walkers w where w.id = uid),
    'waiting_for_trailmate_since', (select q.since from public.wait_queue q where q.walker_id = uid),
    'daily_miles', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'miles', d.miles, 'updated_at', d.updated_at) order by d.day)
                             from public.daily_miles d where d.walker_id = uid), '[]'::jsonb),
    'postcards', coalesce((select jsonb_agg(jsonb_build_object('postcard', p.postcard_id, 'earned_at', p.earned_at,
                             'your_name', p.my_name, 'trailmate_name', p.trailmate_name) order by p.earned_at)
                           from public.walker_postcards p where p.walker_id = uid), '[]'::jsonb),
    'trailmates', coalesce((select jsonb_agg(jsonb_build_object(
                              'your_name', case when p.a = uid then p.a_name else p.b_name end,
                              'trailmate_name', case when p.a = uid then p.b_name else p.a_name end,
                              'started_at', p.started_at, 'ended_at', p.ended_at,
                              'ended_by_you', p.ended_by = uid,
                              'parting_line', p.parting,
                              'nods', coalesce((select jsonb_agg(jsonb_build_object('from_you', n.from_a = (p.a = uid), 'at', n.created_at) order by n.created_at)
                                                from public.nods n where n.pair_id = p.id), '[]'::jsonb)
                            ) order by p.started_at)
                            from public.pairs p where uid in (p.a, p.b)), '[]'::jsonb),
    'walk_now', coalesce((select jsonb_agg(jsonb_build_object(
                            'started_at', w.started_at, 'ended_at', w.ended_at, 'steps', w.steps,
                            'steps_each_minute', w.trace, 'nodded_at_steps', w.nod_steps,
                            'shared_at', w.shared_at, 'nods_from_people_who_walked_with_it', w.nods_back,
                            'walked_with', (select case when m.a = uid then m.b_name else m.a_name end from public.live_matches m where m.id = w.match_id))
                          order by w.started_at)
                          from public.live_walks w where w.walker_id = uid), '[]'::jsonb),
    'reports_you_made', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'note', r.note, 'created_at', r.created_at, 'status', r.status) order by r.created_at)
                                  from public.reports r where r.reporter = uid), '[]'::jsonb)
  );
end;
$$;

-- 7. Only signed-in walkers can call these.
revoke all on function public.walk_now_start(text), public.walk_now_beat(int, text), public.walk_now_rematch(text),
  public.walk_now_nod(bigint, text), public.walk_now_recorded(text), public.walk_now_end(int, text),
  public.walk_now_share(bigint, boolean), public.walk_now_status() from public, anon;
grant execute on function public.walk_now_start(text), public.walk_now_beat(int, text), public.walk_now_rematch(text),
  public.walk_now_nod(bigint, text), public.walk_now_recorded(text), public.walk_now_end(int, text),
  public.walk_now_share(bigint, boolean), public.walk_now_status() to authenticated;
revoke all on function private.nods_sent_today(uuid, text), private.blocked_between(uuid, uuid),
  private.walk_now_match(uuid), private.walk_now_view(uuid, text) from public, anon, authenticated;
