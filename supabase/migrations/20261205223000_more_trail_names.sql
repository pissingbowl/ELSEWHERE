-- More trail names, and a number when the two-word names run out.
-- The two lists grow to 302 and 346 words (104,492 names). They mirror NAME_FIRST and NAME_SECOND
-- in data.js; change both together. Every old word stays, so every name already picked stays valid.
-- trail_name_choices() samples random names instead of sorting every combination. When it can't find five
-- unused two-word names, it adds a number ("Thistle Tram 2"), so there's always a name nobody has.
-- set_trail_name accepts those numbered names (2 and up). Walkers keep the names they have.

create index if not exists walkers_name_lower on public.walkers (lower(walker_name));

create or replace function private.name_first()
returns text[] language sql immutable set search_path to '' as $$
  select array['Tuesday', 'Quiet', 'Velvet', 'Paper', 'Rusty', 'Copper', 'Distant', 'Gentle', 'Pocket', 'Sudden', 'Lunar', 'Foggy', 'Static', 'Woolen', 'Amber', 'Hollow', 'Mellow', 'Polite', 'Spare', 'Tidy', 'Patient', 'Faraway', 'Marble', 'Lamp', 'Attic', 'Sunday', 'Humble', 'Pebble', 'Lantern', 'Thrifty', 'Cobalt', 'Drowsy', 'Gilded', 'Misty', 'Sleepy', 'Breezy', 'Dusty', 'Plaid', 'Tin', 'Wooden', 'Crooked', 'Curious', 'Early', 'Crisp', 'Pale', 'Silver', 'Hushed', 'Rainy', 'Snowy', 'Windy', 'Bashful', 'Nimble', 'Wobbly', 'Tawny', 'Ochre', 'Indigo', 'Jolly', 'Gravel', 'Clover', 'Thistle', 'Monday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Autumn', 'Winter', 'Summer', 'April', 'October', 'November', 'December', 'Evening', 'Twilight', 'Midnight', 'Starlit', 'Moonlit', 'Sunlit', 'Cloudy', 'Drizzly', 'Frosty', 'Balmy', 'Stormy', 'Hazy', 'Dewy', 'Gusty', 'Chilly', 'Toasty', 'Cozy', 'Snug', 'Fuzzy', 'Fluffy', 'Feathered', 'Speckled', 'Dappled', 'Freckled', 'Striped', 'Spotted', 'Checkered', 'Paisley', 'Tweed', 'Corduroy', 'Flannel', 'Linen', 'Cotton', 'Denim', 'Wicker', 'Cedar', 'Maple', 'Birch', 'Willow', 'Juniper', 'Hazel', 'Walnut', 'Chestnut', 'Saffron', 'Paprika', 'Mossy', 'Leafy', 'Grassy', 'Meadow', 'Orchard', 'Harbor', 'Prairie', 'Canyon', 'Valley', 'Ridge', 'Brook', 'Creek', 'River', 'Island', 'Coastal', 'Seaside', 'Tidal', 'Driftwood', 'Sandy', 'Pine', 'Spruce', 'Alpine', 'Arctic', 'Polar', 'Tundra', 'Desert', 'Mesa', 'Granite', 'Slate', 'Flint', 'Quartz', 'Opal', 'Jade', 'Garnet', 'Topaz', 'Pewter', 'Brass', 'Bronze', 'Golden', 'Nickel', 'Teal', 'Cerulean', 'Sage', 'Olive', 'Lilac', 'Lavender', 'Coral', 'Crimson', 'Scarlet', 'Russet', 'Umber', 'Sepia', 'Mauve', 'Mint', 'Lemon', 'Citrus', 'Toffee', 'Cheerful', 'Merry', 'Sunny', 'Plucky', 'Spry', 'Zippy', 'Chipper', 'Dapper', 'Jaunty', 'Whimsical', 'Dreamy', 'Pensive', 'Thoughtful', 'Kindly', 'Friendly', 'Steady', 'Sturdy', 'Hardy', 'Brave', 'Clever', 'Earnest', 'Honest', 'Loyal', 'Modest', 'Gracious', 'Courteous', 'Daring', 'Quirky', 'Peculiar', 'Puzzled', 'Wandering', 'Roaming', 'Rambling', 'Strolling', 'Meandering', 'Ambling', 'Drifting', 'Floating', 'Humming', 'Whistling', 'Singing', 'Dancing', 'Skipping', 'Hopping', 'Tumbling', 'Twirling', 'Waddling', 'Puttering', 'Tinkering', 'Dozing', 'Napping', 'Yawning', 'Sneezing', 'Giggling', 'Chuckling', 'Blinking', 'Waving', 'Nodding', 'Pondering', 'Musing', 'Glowing', 'Twinkling', 'Shimmering', 'Glimmering', 'Flickering', 'Sparkling', 'Rustling', 'Murmuring', 'Whispering', 'Echoing', 'Ticking', 'Clinking', 'Jingling', 'Crackling', 'Fizzy', 'Bubbly', 'Shiny', 'Glossy', 'Satin', 'Woolly', 'Knitted', 'Patchwork', 'Quilted', 'Stitched', 'Folded', 'Painted', 'Polished', 'Rumpled', 'Crumpled', 'Weathered', 'Vintage', 'Antique', 'Borrowed', 'Library', 'Bakery', 'Lighthouse', 'Railway', 'Porch', 'Garden', 'Window', 'Cottage', 'Cabin', 'Museum', 'Carnival', 'Circus', 'Market', 'Village', 'Hilltop', 'Rooftop', 'Backyard', 'Sidewalk', 'Candle', 'Bramble', 'Heather', 'Fennel', 'Dandelion', 'Daisy', 'Tulip', 'Poppy', 'Sunflower', 'Puddle', 'Cardboard', 'Ceramic', 'Porcelain', 'Glass', 'Pinstripe', 'Gingham', 'Tartan'];
$$;

create or replace function private.name_second()
returns text[] language sql immutable set search_path to '' as $$
  select array['Biscuit', 'Ferris', 'Teaspoon', 'Mailbox', 'Ladder', 'Kettle', 'Raincoat', 'Doorknob', 'Trolley', 'Postcard', 'Banjo', 'Moth', 'Sweater', 'Pigeon', 'Thimble', 'Toaster', 'Umbrella', 'Compass', 'Button', 'Parade', 'Tugboat', 'Waffle', 'Turnip', 'Satchel', 'Beacon', 'Stapler', 'Pancake', 'Mitten', 'Walrus', 'Radio', 'Noodle', 'Pretzel', 'Teapot', 'Bicycle', 'Acorn', 'Puffin', 'Otter', 'Badger', 'Marmot', 'Gazebo', 'Kazoo', 'Pinecone', 'Saucer', 'Trumpet', 'Lobster', 'Dumpling', 'Bagel', 'Sardine', 'Tram', 'Canoe', 'Kite', 'Windmill', 'Hammock', 'Parsnip', 'Cactus', 'Scone', 'Locket', 'Spindle', 'Tortoise', 'Zeppelin', 'Heron', 'Wren', 'Robin', 'Sparrow', 'Finch', 'Starling', 'Lark', 'Plover', 'Pelican', 'Penguin', 'Gannet', 'Kestrel', 'Owlet', 'Magpie', 'Jackdaw', 'Raven', 'Goose', 'Gosling', 'Duckling', 'Mallard', 'Swan', 'Stork', 'Crane', 'Flamingo', 'Toucan', 'Parrot', 'Kiwi', 'Emu', 'Hedgehog', 'Squirrel', 'Chipmunk', 'Hamster', 'Ferret', 'Stoat', 'Vole', 'Rabbit', 'Hare', 'Fawn', 'Moose', 'Elk', 'Bison', 'Yak', 'Llama', 'Alpaca', 'Giraffe', 'Zebra', 'Hippo', 'Rhino', 'Panda', 'Koala', 'Wombat', 'Platypus', 'Lemur', 'Armadillo', 'Tapir', 'Capybara', 'Narwhal', 'Manatee', 'Seal', 'Dolphin', 'Orca', 'Octopus', 'Squid', 'Jellyfish', 'Seahorse', 'Snail', 'Beetle', 'Ladybug', 'Firefly', 'Cricket', 'Grasshopper', 'Dragonfly', 'Bumblebee', 'Caterpillar', 'Butterfly', 'Salamander', 'Newt', 'Gecko', 'Iguana', 'Tadpole', 'Minnow', 'Trout', 'Salmon', 'Herring', 'Mackerel', 'Haddock', 'Accordion', 'Ukulele', 'Fiddle', 'Harmonica', 'Tuba', 'Cello', 'Piccolo', 'Xylophone', 'Tambourine', 'Bugle', 'Bagpipe', 'Mandolin', 'Oboe', 'Lute', 'Harp', 'Typewriter', 'Gramophone', 'Jukebox', 'Telescope', 'Periscope', 'Sextant', 'Barometer', 'Candlestick', 'Chandelier', 'Lampshade', 'Doormat', 'Bookshelf', 'Bookmark', 'Notebook', 'Crayon', 'Paintbrush', 'Easel', 'Inkwell', 'Envelope', 'Parcel', 'Telegram', 'Clocktower', 'Sundial', 'Hourglass', 'Weathervane', 'Birdhouse', 'Birdbath', 'Rowboat', 'Sailboat', 'Ferry', 'Gondola', 'Locomotive', 'Steamboat', 'Scooter', 'Tricycle', 'Unicycle', 'Wagon', 'Wheelbarrow', 'Sled', 'Toboggan', 'Snowshoe', 'Balloon', 'Paddle', 'Anchor', 'Buoy', 'Croissant', 'Pierogi', 'Ravioli', 'Gnocchi', 'Porridge', 'Oatmeal', 'Marshmallow', 'Gumdrop', 'Jellybean', 'Popcorn', 'Pudding', 'Custard', 'Strudel', 'Cobbler', 'Crumble', 'Fritter', 'Flapjack', 'Biscotti', 'Macaron', 'Meringue', 'Kumquat', 'Rhubarb', 'Radish', 'Cabbage', 'Pumpkin', 'Artichoke', 'Beet', 'Potato', 'Lentil', 'Apricot', 'Persimmon', 'Gooseberry', 'Elderberry', 'Huckleberry', 'Papaya', 'Pear', 'Fig', 'Quince', 'Scarf', 'Beanie', 'Bonnet', 'Fedora', 'Bowler', 'Beret', 'Slipper', 'Cardigan', 'Poncho', 'Parka', 'Waistcoat', 'Shoelace', 'Bowtie', 'Pinafore', 'Armchair', 'Bookcase', 'Footstool', 'Cushion', 'Pillow', 'Quilt', 'Blanket', 'Curtain', 'Windowsill', 'Chimney', 'Teacup', 'Ladle', 'Spatula', 'Whisk', 'Colander', 'Sieve', 'Thermos', 'Hamper', 'Clothespin', 'Broom', 'Dustpan', 'Pinwheel', 'Jigsaw', 'Domino', 'Kaleidoscope', 'Snowglobe', 'Puppet', 'Marionette', 'Bobbin', 'Spool', 'Zipper', 'Buckle', 'Lanyard', 'Keyring', 'Padlock', 'Pulley', 'Sprocket', 'Gizmo', 'Widget', 'Boulder', 'Pond', 'Glacier', 'Volcano', 'Comet', 'Meteor', 'Nebula', 'Planet', 'Moonbeam', 'Sunbeam', 'Rainbow', 'Icicle', 'Raindrop', 'Fern', 'Toadstool', 'Thicket', 'Hedgerow', 'Haystack', 'Gourd', 'Seedling', 'Sapling', 'Tumbleweed', 'Seashell', 'Sandcastle', 'Tidepool', 'Lagoon', 'Fjord', 'Geyser', 'Carousel', 'Pinball', 'Bandstand', 'Boardwalk', 'Footbridge', 'Signpost', 'Lamppost', 'Tollbooth', 'Funicular', 'Airship', 'Biplane', 'Glider', 'Satellite', 'Scarecrow', 'Rucksack', 'Knapsack', 'Duffel', 'Suitcase', 'Bandana', 'Sundae', 'Muffler'];
$$;

revoke all on function private.name_first() from public, anon, authenticated;
revoke all on function private.name_second() from public, anon, authenticated;

-- Five names no walker has, in random order. Callable before sign-in, since the name is picked first.
create or replace function public.trail_name_choices()
returns text[]
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  f text[] := private.name_first();
  s text[] := private.name_second();
  picks text[] := '{}';
  n text;
  k int;
  tries int := 0;
begin
  while coalesce(array_length(picks, 1), 0) < 5 and tries < 200 loop
    tries := tries + 1;
    n := f[1 + floor(random() * array_length(f, 1))::int] || ' ' || s[1 + floor(random() * array_length(s, 1))::int];
    if n <> all (picks) and not exists (select 1 from public.walkers w where lower(w.walker_name) = lower(n)) then
      picks := picks || n;
    end if;
  end loop;
  -- The two-word names are nearly all taken: a number on the end keeps every name unique.
  while coalesce(array_length(picks, 1), 0) < 5 loop
    n := f[1 + floor(random() * array_length(f, 1))::int] || ' ' || s[1 + floor(random() * array_length(s, 1))::int];
    select count(*)::int + 2 into k from public.walkers w where lower(w.walker_name) like lower(n) || ' %';
    while (n || ' ' || k) = any (picks)
       or exists (select 1 from public.walkers w where lower(w.walker_name) = lower(n || ' ' || k)) loop
      k := k + 1;
    end loop;
    picks := picks || (n || ' ' || k);
  end loop;
  return picks;
end;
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
  if f is null and not ((array_length(parts, 1) = 2
                         or (array_length(parts, 1) = 3 and parts[3] ~ '^([2-9]|[1-9][0-9]{1,8})$'))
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
