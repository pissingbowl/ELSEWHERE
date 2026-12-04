# Elsewhere: decisions log

What's been decided, who decided it, and what's still open. Charlie's answers to the CAMINO list (turn 179, Dec 4) are marked **Charlie**. Picks marked **(pick, reversible)** were made overnight on Dec 4, 2026 so work could keep moving; Charlie can reverse any of them. This file feeds the rules doc ("Elsewhere rules") the next time it's updated.

## What Elsewhere is (Charlie, Dec 4). Read this first.

Charlie's words: "the message isn't just that your steps count towards a long walk, it's that another person is doing it with you." And: "the whole point to begin with was to have another person count steps with you."

So the other person is the product. A Trailmate should be plain to see wherever it matters: their trail name, their miles adding to yours, their nods, the cabinet the two of you are filling. Don't shrink them to a footnote or lead with a walker alone.

What's parked is only the live part: Walk now, and watching someone's steps move in real time. Whether the app should ever hint that a Trailmate is out right now belongs to the open thinking session, so neither build it nor write it out of the copy until Charlie decides.

Every step counts the same, and nobody is ranked or made to feel behind.

Claude's and Duet's suggestions in this file are only suggestions. A decision is something Charlie said. When the two disagree, Charlie's words win, and an unclear call waits for him.

## Latest: Walk now is parked (Charlie, Dec 4, morning)

Charlie's words: "the whole point to begin with was to have another person count steps with you", and Walk now "made it come too close... we don't want that instant live step count thing, at least not right now." Also: "the message isn't just that your steps count towards a long walk, it's that another person is doing it with you." Nods are fine.

His read on who it would serve: many people already have a friend to call or text when they head out, so being matched live with someone can come across as lonely. The only reasons to bring another person along in the moment would be points, or enjoying being with someone at that exact moment.

What follows from that:
- **Elsewhere runs on a slow clock.** Each Trailmate walks whenever they like, and the steps meet in the cabinet. Nobody watches anyone's steps move live. A live step count would also tell a Trailmate exactly when someone left home and when they stopped; daily totals don't.
- **Walk now is off everywhere, previews included** (`WALK_NOW = false` in app.js). The screens, server functions and tables stay so it can come back. Migration `20261204180000_park_walk_now.sql` stops signed-in walkers calling the Walk now functions directly; it isn't applied yet and goes live when this branch ships. The 30-day retention cleanup stays on and only erases old preview test walks.
- **The privacy policy and the App Store draft no longer describe Walk now**, since nobody can use it.
- **Pair nods stay.** They were never part of Walk now.
- **The iPhone app drops the Walk now Live Activity** (branch `ios`). Apple Health, Keeper and push for nods stay.

## Next idea to try: the same-time postcard (approved Dec 4)

The good part of Walk now, kept as a discovery. When two Trailmates happen to walk during the same part of the day, both get a rare postcard afterwards, something like "Same sky. You and Reed were both out this morning." Nothing is live and nobody arranges it: the app notices the overlap after the fact. Suggested rules (Claude's, Charlie can change them):
- Parts of the day only (morning, afternoon, evening, night), never a clock time, so it says almost nothing about anyone's routine.
- Worked out from step data after both walks are done, never from a live connection.
- At most once a week per pair, so it stays a surprise.
- Needs steps with times of day, which Apple Health provides; the web version only has daily totals, so this ships with or after the iPhone app.

## Thinking session (open)

How close the other person should feel, now that Walk now is parked. Charlie's position so far: the companionship is the product, another person doing it with you, on a slow clock. Still open: what a walker should feel when they see their Trailmate's steps, and what else besides nods you can do toward them.

## Decided

| Area | Decision | Source |
|---|---|---|
| Name | The app is **Elsewhere** (formerly The Long Walk). Paired walkers are **Trailmates**. Brand: Liminal Oddities. | Charlie |
| Who can walk | Adults only, 18+. Checked on the age screen (birth date stays on the phone) and enforced on the server: `ensure_walker` refuses a non-device account without `adult = true`, and the account records `adult_confirmed_at`. | Built Dec 4 |
| Consent | Starting a walk means agreeing to the Terms and Privacy Policy. The server records the Terms version (`2026-12-04`) and time. A new Terms version can ask again through `accept_terms`. | Built Dec 4 |
| Location | **No GPS, ever**, still true. The app never asks for location and the browser is barred from it (`geolocation=()`). Local postcards come from a city the walker types (below). | Landing page promise |
| Cookies | No cookies at all. Three localStorage keys: `longwalk.v1` (the walk on this phone), `longwalk.acct` (this phone's account), `longwalk.auth` (the signed-in session). | Built Dec 4 |
| Postcards | Saved to the account, so a new phone or a reinstall keeps every one (`save_postcards` / `my_postcards`). | Built Dec 4 (open item 9) |
| Journal tab | Renamed **Postcards**. | Built Dec 4 (open item 12) |
| Safety | **Report or block** a Trailmate: pick a reason, add a note, the leg ends at once, the two are never paired again, and the Trailmate isn't told. Admins review reports in Settings. | Built Dec 4 (part of open item 18) |
| Your data | **Download my data** in Settings gives one file with everything from the server and the phone. **Delete my account** erases it. | Built Dec 4 |
| Sign-in providers | **All four at launch: Apple, Google, Facebook and email.** Built on branch `signin`: each button shows itself once its provider is switched on in Supabase. Email uses a six-digit code. People who started "on this phone only" can add a sign-in from Settings. | Charlie (turn 179) |
| Trail names | **A short quiz gives a meaningful name, or they take a random one.** "Names aren't really important." Built on branch `name-quiz`: three questions, 30 names in six families, each with a one-line meaning. A chosen name stays through pairing and new walks; a drawn name still matches the Trailmate's family. Names are only ever picked from the list, never typed. | Charlie (turn 179) |
| Trail names (Dec 4, later) | **Walkers pick one of five randomly generated two-word names, and no two walkers share one.** Charlie: "let someone pick out of a list of 5 randomly generated", "they should be offered 5 names of a ton we randomly generate. two names should not be identical", "2" (no two walkers ever share a name), then "make it live". Each name is a word from `NAME_FIRST` and one from `NAME_SECOND` (data.js, 60 words each, 3,600 names). `trail_name_choices()` offers five nobody has; `set_trail_name` accepts exactly the list names, refuses a taken one ("trail name taken", and the app shows a new five), and still takes the old family names from older copies of the app (migration `20261204210000_picked_trail_names`). No reroll and no typing. Existing walkers keep their names. A picked name never changes in pairing. The typed-name branch never shipped. |
| Landing layout | **Keep the phone screen for now.** Built on branch `landing`: the welcome is the signed-out page, with "Nobody walks alone.", a contour ground, and an example phone beside it on wide screens. The phone shows an ordinary pair week, not Walk now, until Walk now ships. | Charlie (turn 179) |
| Walk now | **Parked.** Was planned as the lead feature (Trailmate if they're out, then a stranger who's out, then a labeled recording). Off everywhere since Dec 4; see Latest above. | Charlie, Dec 4 |
| Display styles | **Next six are Claude's pick, with snow globes for December.** Ornaments, lava lamps, kites, paper boats, gardens and hourglasses are in PR #2; snow globes are already in the app. | Charlie (turn 179) |
| Vercel | Connected: project `elsewhere`, live at elsewhere-seven-zeta.vercel.app, a preview for every branch. The old beta project stays untouched. | Charlie, Dec 4 |
| Serviceable software | **Anything a walker can do by accident, support can fix.** First case: "Finish your leg" can be undone by the walker for ten minutes, and after that an admin can reconnect the pair from Settings > Admin. Every undo and reconnect is written to a private support log. A leg that ended in a report can't be reconnected. | Charlie, Dec 4 |
| Walk now (server) | Built and live in the database: `walk_now_start`, heartbeats, matching (Trailmate first, then someone else who's out), five nods a day. Parked with the feature: nothing in the app calls it, and the park migration revokes direct calls when it ships. | Built Dec 4, parked Dec 4 |
| Local postcards (typed city) | **Built on branch `launch-web`.** Settings > "Where you're walking": type a city (aliases like NYC, SF, CDMX work). Every mile logged while it's set counts toward that city; at 1 mile (`LOCAL_MILES` in local.js) its postcard arrives, labeled LOCAL POSTCARD. 16 cities to start, each with a drawing and a true fact. The typed city and miles per city stay on the phone; only the earned postcard goes to the account, like any other. The privacy policy says so. Rough location checked on the phone waits for new landing copy. | Charlie (turn 179), typed city first (pick, reversible) |
| Walk now retention | **Moot while Walk now is parked**; the nightly cleanup stays on and only clears old preview test walks. As built: **finished Walk now sessions are erased after 30 days**, unless the walker has shared the walk; a shared walk stays while it's shared. One setting: `private.app_config`, key `walk_now_keep_days`. Migration `20261204090000_walk_now_retention.sql` applied Dec 4 with the merge; runs nightly at 09:15 UTC via pg_cron (switched on Dec 4, migration 20261204170000). Trailmate legs, miles, postcards and Trailmate nods aren't touched. | CAMINO plan (30 days); left open-walk cleanup in too (pick, reversible) |
| Headline | **"Nobody walks alone." stays until Charlie picks.** It's one line in `config.js` (`TAGLINE`), with three alternatives commented beneath. It drives the landing page, the Walk now card label and the shared-postcard footer together. | Charlie to pick |
| Domain, support email, entity | One line each in `config.js`. The build fills them into the legal pages; the join function takes the new domain from its `SITE_ORIGIN` secret. | Built on `launch-web` |
| Landing phone copy | "Walking with Reed" became **"Reed's out walking too"**, and the two side-by-side weekly bars became one combined bar (you and Reed stacked, with the total). | CAMINO turn 184 |
| "Walking today" stat | Hidden on the "Everyone, together" card until it's above zero, so a quiet morning never reads "0 walking today". | CAMINO plan |
| Everything else on the CAMINO list | "The rest I agree on all", to be worked out with Duet. | Charlie (turn 179) |

## Left on paper on purpose

- **Location postcards by rough location** (open item 3, second half). The typed-city half is built. Checking a rough location on the phone still changes the "No GPS, ever" line on the landing and in the privacy policy. Before code: new landing copy (for example "Only your city, only if you say so"), a privacy policy section, and the Permissions-Policy header opened for this one screen.
- **Partner offers** (open item 4). Involves outside businesses and rules for keeping them tasteful. Needs Charlie.

## Still open

- **Legal pages**: entity name, contact email and a lawyer's review (see `LAUNCH-CHECKLIST.md`).
- **Real sign-in** (open item 8): the app side is built; switching each provider on needs accounts only Charlie can open (`LAUNCH-CHECKLIST.md` has the steps).
- **Walk now**: parked. Coming back is Charlie's call after the thinking session; it would need the park migration reversed and `WALK_NOW` set to true.
- **Keeper subscription**, native iPhone app, Live Activity, App Store paperwork, beta switch off, test data wipe: see the CAMINO list, items 14 to 22.
