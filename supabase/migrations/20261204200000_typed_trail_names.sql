-- Typed trail names (Charlie, Dec 4): a walker types the name they want to be called, or takes a random one.
-- NOT APPLIED. Apply together with the typed-names app change, on Charlie's "ship".
--
-- Rules, matched by the app (app.js, nameProblem):
--   letters and single spaces only, 2 to 16 characters, so no digits, @, slashes or web addresses;
--   no words that point to an app or account (insta, snap, gmail, www, com...), no spelled-out numbers;
--   no slurs or sexual terms (server only, private.blocked_name_words).
-- Names already in use stay as they are; the rules apply when a name is set.
-- A name that gets through can still be reported with the existing 'name' report reason.

create table if not exists private.blocked_name_words (
  word text primary key,
  whole_word boolean not null  -- true: blocks the word on its own; false: blocks it anywhere, spaces ignored
);
revoke all on private.blocked_name_words from public, anon, authenticated;

insert into private.blocked_name_words (word, whole_word) values
  -- anywhere in the name, spaces ignored
  ('fuck', false), ('shit', false), ('cunt', false), ('nigger', false), ('nigga', false), ('faggot', false),
  ('retard', false), ('whore', false), ('slut', false), ('bitch', false), ('rapist', false), ('penis', false),
  ('vagina', false), ('dildo', false), ('blowjob', false), ('handjob', false), ('cumshot', false), ('porn', false),
  ('wetback', false), ('tranny', false), ('boobs', false), ('jizz', false), ('horny', false), ('milf', false),
  ('hitler', false), ('twat', false), ('wank', false), ('asshole', false), ('bastard', false), ('skank', false),
  ('incest', false), ('pedophile', false), ('paedophile', false), ('molest', false), ('beaner', false),
  ('towelhead', false), ('raghead', false), ('cocksucker', false), ('orgasm', false), ('masturbat', false),
  ('instagram', false), ('snapchat', false), ('onlyfans', false), ('whatsapp', false), ('tiktok', false),
  ('cashapp', false), ('gmail', false), ('hotmail', false),
  -- only as a word of its own, because the letters turn up inside ordinary names (Grape, Peacock, Janus)
  ('rape', true), ('nazi', true), ('kike', true), ('spic', true), ('chink', true), ('gook', true), ('dyke', true),
  ('coon', true), ('paki', true), ('cock', true), ('dick', true), ('pussy', true), ('tits', true), ('anal', true),
  ('anus', true), ('cum', true), ('nude', true), ('nudes', true), ('sex', true), ('sexy', true), ('heil', true),
  ('kkk', true), ('hoe', true), ('pedo', true), ('negro', true), ('kys', true), ('fag', true), ('fags', true),
  ('insta', true), ('ig', true), ('snap', true), ('kik', true), ('discord', true), ('telegram', true),
  ('twitter', true), ('facebook', true), ('fb', true), ('venmo', true), ('paypal', true), ('zelle', true),
  ('email', true), ('yahoo', true), ('icloud', true), ('dm', true), ('dms', true), ('www', true), ('http', true),
  ('https', true), ('com', true), ('dot', true)
on conflict (word) do update set whole_word = excluded.whole_word;

-- The name as it will be stored: trimmed, with runs of spaces made single.
create or replace function private.clean_trail_name(n text)
returns text language sql immutable set search_path to '' as $$
  select regexp_replace(btrim(coalesce(n, '')), '\s+', ' ', 'g');
$$;

-- null when the name is fine, otherwise one of: length, characters, handle, numbers, blocked.
create or replace function private.trail_name_problem(n text)
returns text language plpgsql stable set search_path to '' as $$
declare
  c text := private.clean_trail_name(n);
  low text;
  words text[];
  squashed text;
begin
  if char_length(c) < 2 or char_length(c) > 16 then return 'length'; end if;
  if c !~ '^[[:alpha:]]+( [[:alpha:]]+)*$' then return 'characters'; end if;
  low := translate(lower(c), 'àáâãäåçèéêëìíîïñòóôõöøùúûüýÿ', 'aaaaaaceeeeiiiinoooooouuuuyy');
  words := string_to_array(low, ' ');
  squashed := replace(low, ' ', '');
  if (select count(*) from unnest(words) w
      where w in ('zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten')) >= 2 then
    return 'numbers';
  end if;
  if exists (select 1 from private.blocked_name_words b
             where b.word in ('insta', 'ig', 'snap', 'kik', 'discord', 'telegram', 'twitter', 'facebook', 'fb', 'venmo',
                              'paypal', 'zelle', 'email', 'yahoo', 'icloud', 'dm', 'dms', 'www', 'http', 'https', 'com',
                              'dot', 'instagram', 'snapchat', 'onlyfans', 'whatsapp', 'tiktok', 'cashapp', 'gmail', 'hotmail')
               and ((b.whole_word and b.word = any (words)) or (not b.whole_word and position(b.word in squashed) > 0))) then
    return 'handle';
  end if;
  if exists (select 1 from private.blocked_name_words b
             where (b.whole_word and b.word = any (words)) or (not b.whole_word and position(b.word in squashed) > 0)) then
    return 'blocked';
  end if;
  return null;
end;
$$;

-- The app checks a typed name before the walker moves on, including before they have an account.
create or replace function public.trail_name_ok(name text)
returns text language sql stable security definer set search_path to '' as $$
  select private.trail_name_problem(name);
$$;
revoke all on function public.trail_name_ok(text) from public;
grant execute on function public.trail_name_ok(text) to anon, authenticated;

-- Any name that passes the rules. A name from the family lists still sets that family (the random draw);
-- a typed name keeps the walker's current family.
create or replace function public.set_trail_name(name text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  c text := private.clean_trail_name(name);
  problem text := private.trail_name_problem(name);
  f int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  if problem is not null then raise exception 'trail name not allowed: %', problem; end if;
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then
    raise exception 'not while walking with someone';
  end if;
  select i into f from generate_series(0, 5) i where c = any (private.family_names(i)) limit 1;
  update public.walkers set walker_name = c, family = coalesce(f, family), name_chosen = true where id = uid
    returning family into f;
  return jsonb_build_object('name', c, 'family', f);
end;
$$;
revoke all on function public.set_trail_name(text) from public, anon;
grant execute on function public.set_trail_name(text) to authenticated;

-- Pairing: a chosen name is never changed. The queue prefers someone whose name differs from yours;
-- if the only walker waiting has the same name, you pair anyway and both keep it.
-- A name the app drew at random still changes to match the Trailmate's family, as before.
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
    order by (lower(w.walker_name) = lower(me.walker_name)), q.since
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
