-- Elsewhere: accounts, consent records, data export, report and block, and postcards kept on the account.
-- Every client call still goes through security-definer functions that check auth.uid(); no table gains
-- a client grant.

-- 1. Consent records on the walker.
alter table public.walkers add column if not exists agreed_terms text;
alter table public.walkers add column if not exists agreed_at timestamptz;
alter table public.walkers add column if not exists adult_confirmed_at timestamptz;
-- Walkers made by the join function confirmed their age there.
update public.walkers set adult_confirmed_at = joined_at where adult_confirmed_at is null;

-- 2. ensure_walker records the Terms version and the 18+ confirmation.
-- Phone accounts (app_metadata.kind = 'device', which only the service role can set) confirmed their age
-- in the join function. Any other account (Apple, Google or email sign-in) must send adult = true, which
-- the app only does after the 18+ checkbox is ticked. The old no-argument version is dropped so PostgREST
-- has a single function to call; callers that send no arguments still work through the defaults.
drop function if exists public.ensure_walker();
create or replace function public.ensure_walker(terms text default null, adult boolean default null)
returns void
language plpgsql security definer
set search_path = ''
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
          left(terms, 40), case when terms is null then null else now() end, now());
end;
$$;

create or replace function public.accept_terms(version text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if version is null or length(version) = 0 then raise exception 'no version'; end if;
  update public.walkers set agreed_terms = left(version, 40), agreed_at = now() where id = auth.uid();
end;
$$;

-- 3. Postcards kept on the account, so a new phone or a reinstall keeps every one.
create table if not exists public.walker_postcards (
  walker_id uuid not null references public.walkers(id) on delete cascade,
  postcard_id text not null check (postcard_id ~ '^[a-z0-9-]{1,40}$'),
  earned_at timestamptz not null,
  walk_day int check (walk_day between 0 and 100000),
  my_name text check (length(my_name) <= 40),
  trailmate_name text check (length(trailmate_name) <= 40),
  inherited boolean not null default false,
  saved_at timestamptz not null default now(),
  primary key (walker_id, postcard_id)
);
alter table public.walker_postcards enable row level security;
revoke all on public.walker_postcards from public, anon, authenticated;

-- Saves postcards earned on this phone. Takes an object of postcard id to {at, day, me, with, inherited}.
-- The first save of a postcard wins, so a later phone can't rewrite when or with whom it was earned.
create or replace function public.save_postcards(cards jsonb)
returns int
language plpgsql security definer
set search_path = ''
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
  return n;
end;
$$;

-- The caller's postcards, in the shape the app keeps them: id -> {at, day, me, with, inherited}.
create or replace function public.my_postcards()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.postcard_id, jsonb_strip_nulls(jsonb_build_object(
           'at', floor(extract(epoch from p.earned_at) * 1000)::bigint,
           'day', p.walk_day, 'me', p.my_name, 'with', p.trailmate_name,
           'inherited', case when p.inherited then true else null end))), '{}'::jsonb)
    from public.walker_postcards p where p.walker_id = (select auth.uid());
$$;

-- 4. Report and block. Reporting a Trailmate ends the leg, and request_pair never pairs two walkers who
-- have walked together before, so a report is also a permanent block.
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  pair_id bigint references public.pairs(id) on delete set null,
  reporter uuid references public.walkers(id) on delete set null,
  reported uuid references public.walkers(id) on delete set null,
  reported_name text,
  reason text not null check (reason in ('name', 'nods', 'underage', 'impersonation', 'other')),
  note text check (length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists reports_open on public.reports (created_at) where status = 'open';
create index if not exists reports_reporter_time on public.reports (reporter, created_at desc);
alter table public.reports enable row level security;
revoke all on public.reports from public, anon, authenticated;

create or replace function public.report_trailmate(reason text, note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.pairs;
  partner uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if reason not in ('name', 'nods', 'underage', 'impersonation', 'other') then raise exception 'unknown reason'; end if;
  if (select count(*) from public.reports where reporter = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many reports';
  end if;
  -- The current Trailmate, or the most recent one if the leg ended in the last week.
  select * into p from public.pairs where uid in (a, b)
    and (ended_at is null or ended_at > now() - interval '7 days')
    order by (ended_at is null) desc, coalesce(ended_at, started_at) desc limit 1;
  if p.id is null then raise exception 'no trailmate to report'; end if;
  partner := case when p.a = uid then p.b else p.a end;
  insert into public.reports (pair_id, reporter, reported, reported_name, reason, note)
  values (p.id, uid, partner, case when p.a = uid then p.b_name else p.a_name end, reason,
          nullif(left(btrim(coalesce(note, '')), 500), ''));
  if p.ended_at is null then perform private.end_pair(uid, null); end if;
end;
$$;

-- Reports for admins to review in the app.
create or replace function public.admin_reports(include_closed boolean default false)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.walkers where id = auth.uid() and is_admin) then raise exception 'admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'note', r.note, 'status', r.status, 'created_at', r.created_at,
           'reported_name', r.reported_name, 'reported_still_here', r.reported is not null,
           'reports_against_them', (select count(*) from public.reports x where x.reported = r.reported and r.reported is not null))
           order by r.created_at desc)
         from public.reports r where include_closed or r.status = 'open'), '[]'::jsonb);
end;
$$;

create or replace function public.admin_close_report(report_id bigint, outcome text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.walkers where id = auth.uid() and is_admin) then raise exception 'admins only'; end if;
  if outcome not in ('reviewed', 'actioned', 'dismissed') then raise exception 'unknown outcome'; end if;
  update public.reports set status = outcome, reviewed_at = now() where id = report_id;
end;
$$;

-- 5. Everything the server holds about the caller, for "Download my data".
-- A Trailmate appears only by the name the app gave them, never by account id.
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
    'reports_you_made', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'note', r.note, 'created_at', r.created_at, 'status', r.status) order by r.created_at)
                                  from public.reports r where r.reporter = uid), '[]'::jsonb)
  );
end;
$$;

-- 6. Grants: signed-in walkers only.
revoke all on function public.ensure_walker(text, boolean) from public, anon;
revoke all on function public.accept_terms(text) from public, anon;
revoke all on function public.save_postcards(jsonb) from public, anon;
revoke all on function public.my_postcards() from public, anon;
revoke all on function public.report_trailmate(text, text) from public, anon;
revoke all on function public.admin_reports(boolean) from public, anon;
revoke all on function public.admin_close_report(bigint, text) from public, anon;
revoke all on function public.my_data() from public, anon;
grant execute on function public.ensure_walker(text, boolean), public.accept_terms(text), public.save_postcards(jsonb),
  public.my_postcards(), public.report_trailmate(text, text), public.admin_reports(boolean),
  public.admin_close_report(bigint, text), public.my_data() to authenticated;
