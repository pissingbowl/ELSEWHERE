-- Trail names: a walker picks one of five names, each a word from private.name_first() and one from
-- private.name_second(). These two lists mirror NAME_FIRST and NAME_SECOND in data.js; change both together.
-- set_trail_name accepts exactly those two-word names, plus the old one-word family names so an older copy
-- of the app keeps working. A picked name is never changed by pairing: request_pair now prefers a partner
-- with a different name and no longer renames a walker who chose theirs.
-- No two walkers share a picked name: trail_name_choices() offers five names nobody has, and set_trail_name
-- refuses one taken in the meantime with 'trail name taken', so the app shows a new five.

create or replace function private.name_first()
returns text[] language sql immutable set search_path to '' as $$
  select array['Tuesday', 'Quiet', 'Velvet', 'Paper', 'Rusty', 'Copper', 'Distant', 'Gentle', 'Pocket', 'Sudden', 'Lunar', 'Foggy', 'Static', 'Woolen', 'Amber', 'Hollow', 'Mellow', 'Polite', 'Spare', 'Tidy', 'Patient', 'Faraway', 'Marble', 'Lamp', 'Attic', 'Sunday', 'Humble', 'Pebble', 'Lantern', 'Thrifty', 'Cobalt', 'Drowsy', 'Gilded', 'Misty', 'Sleepy', 'Breezy', 'Dusty', 'Plaid', 'Tin', 'Wooden', 'Crooked', 'Curious', 'Early', 'Crisp', 'Pale', 'Silver', 'Hushed', 'Rainy', 'Snowy', 'Windy', 'Bashful', 'Nimble', 'Wobbly', 'Tawny', 'Ochre', 'Indigo', 'Jolly', 'Gravel', 'Clover', 'Thistle'];
$$;

create or replace function private.name_second()
returns text[] language sql immutable set search_path to '' as $$
  select array['Biscuit', 'Ferris', 'Teaspoon', 'Mailbox', 'Ladder', 'Kettle', 'Raincoat', 'Doorknob', 'Trolley', 'Postcard', 'Banjo', 'Moth', 'Sweater', 'Pigeon', 'Thimble', 'Toaster', 'Umbrella', 'Compass', 'Button', 'Parade', 'Tugboat', 'Waffle', 'Turnip', 'Satchel', 'Beacon', 'Stapler', 'Pancake', 'Mitten', 'Walrus', 'Radio', 'Noodle', 'Pretzel', 'Teapot', 'Bicycle', 'Acorn', 'Puffin', 'Otter', 'Badger', 'Marmot', 'Gazebo', 'Kazoo', 'Pinecone', 'Saucer', 'Trumpet', 'Lobster', 'Dumpling', 'Bagel', 'Sardine', 'Tram', 'Canoe', 'Kite', 'Windmill', 'Hammock', 'Parsnip', 'Cactus', 'Scone', 'Locket', 'Spindle', 'Tortoise', 'Zeppelin'];
$$;

revoke all on function private.name_first() from public, anon, authenticated;
revoke all on function private.name_second() from public, anon, authenticated;

-- Five names no walker has, in random order. Callable before sign-in, since the name is picked first.
create or replace function public.trail_name_choices()
returns text[]
language sql
volatile
security definer
set search_path to ''
as $$
  select coalesce(array_agg(n), '{}') from (
    select f || ' ' || s as n
      from unnest(private.name_first()) f, unnest(private.name_second()) s
      where not exists (select 1 from public.walkers w where lower(w.walker_name) = lower(f || ' ' || s))
      order by random()
      limit 5
  ) t;
$$;

revoke all on function public.trail_name_choices() from public;
grant execute on function public.trail_name_choices() to anon, authenticated;

create or replace function public.set_trail_name(name text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  parts text[] := string_to_array(coalesce(name, ''), ' ');
  f int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  select i into f from generate_series(0, 5) i where name = any (private.family_names(i)) limit 1;
  if f is null and not (array_length(parts, 1) = 2
                        and parts[1] = any (private.name_first())
                        and parts[2] = any (private.name_second())) then
    raise exception 'not a trail name';
  end if;
  if exists (select 1 from public.pairs where ended_at is null and uid in (a, b)) then
    raise exception 'not while walking with someone';
  end if;
  if f is null then
    perform pg_advisory_xact_lock(hashtext('elsewhere-trail-names'));
    if exists (select 1 from public.walkers where id <> uid and lower(walker_name) = lower(name)) then
      raise exception 'trail name taken';
    end if;
  end if;
  update public.walkers set walker_name = name, family = coalesce(f, family), name_chosen = true where id = uid
    returning family into f;
  return jsonb_build_object('name', name, 'family', f);
end;
$$;

revoke all on function public.set_trail_name(text) from public, anon;
grant execute on function public.set_trail_name(text) to authenticated;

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
