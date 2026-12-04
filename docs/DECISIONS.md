# Elsewhere: decisions log

What's been decided, who decided it, and what's still open. Charlie's answers to the CAMINO list (turn 179, Dec 4) are marked **Charlie**. Picks marked **(pick, reversible)** were made overnight on Dec 4, 2026 so work could keep moving; Charlie can reverse any of them. This file feeds the rules doc ("Elsewhere rules") the next time it's updated.

## Decided

| Area | Decision | Source |
|---|---|---|
| Name | The app is **Elsewhere** (formerly The Long Walk). Paired walkers are **Trailmates**. Brand: Liminal Oddities. | Charlie |
| Who can walk | Adults only, 18+. Checked on the age screen (birth date stays on the phone) and enforced on the server: `ensure_walker` refuses a non-device account without `adult = true`, and the account records `adult_confirmed_at`. | Built Dec 4 |
| Consent | Starting a walk means agreeing to the Terms and Privacy Policy. The server records the Terms version (`2026-12-04`) and time. A new Terms version can ask again through `accept_terms`. | Built Dec 4 |
| Location | **No GPS, ever**, today. The app never asks for location and the browser is barred from it (`geolocation=()`). Location postcards are approved (see below) but not built, so this still holds until the landing copy changes. | Landing page promise |
| Cookies | No cookies at all. Three localStorage keys: `longwalk.v1` (the walk on this phone), `longwalk.acct` (this phone's account), `longwalk.auth` (the signed-in session). | Built Dec 4 |
| Postcards | Saved to the account, so a new phone or a reinstall keeps every one (`save_postcards` / `my_postcards`). | Built Dec 4 (open item 9) |
| Journal tab | Renamed **Postcards**. | Built Dec 4 (open item 12) |
| Safety | **Report or block** a Trailmate: pick a reason, add a note, the leg ends at once, the two are never paired again, and the Trailmate isn't told. Admins review reports in Settings. | Built Dec 4 (part of open item 18) |
| Your data | **Download my data** in Settings gives one file with everything from the server and the phone. **Delete my account** erases it. | Built Dec 4 |
| Sign-in providers | **All four at launch: Apple, Google, Facebook and email.** Built on branch `signin`: each button shows itself once its provider is switched on in Supabase. Email uses a six-digit code. People who started "on this phone only" can add a sign-in from Settings. | Charlie (turn 179) |
| Trail names | **A short quiz gives a meaningful name, or they take a random one.** "Names aren't really important." Built on branch `name-quiz`: three questions, 30 names in six families, each with a one-line meaning. A chosen name stays through pairing and new walks; a drawn name still matches the Trailmate's family. Names are only ever picked from the list, never typed. | Charlie (turn 179) |
| Landing layout | **Keep the phone screen for now.** Built on branch `landing`: the welcome is the signed-out page, with "Nobody walks alone.", a contour ground, and an example phone beside it on wide screens. The phone shows an ordinary pair week, not Walk now, until Walk now ships. | Charlie (turn 179) |
| Walk now | The lead feature. Order of who you walk with: your Trailmate if they're out, then a stranger who's out, then a recorded walk, always labeled as a recording. Nods are capped at 5 a day per walk. | CAMINO plan |
| Display styles | **Next six are Claude's pick, with snow globes for December.** Ornaments, lava lamps, kites, paper boats, gardens and hourglasses are in PR #2; snow globes are already in the app. | Charlie (turn 179) |
| Vercel | Connected: project `elsewhere`, live at elsewhere-seven-zeta.vercel.app, a preview for every branch. The old beta project stays untouched. | Charlie, Dec 4 |
| Serviceable software | **Anything a walker can do by accident, support can fix.** First case: "Finish your leg" can be undone by the walker for ten minutes, and after that an admin can reconnect the pair from Settings > Admin. Every undo and reconnect is written to a private support log. A leg that ended in a report can't be reconnected. | Charlie, Dec 4 |
| Walk now (server) | Built and live in the database: `walk_now_start`, heartbeats, matching (Trailmate first, then someone else who's out), five nods a day. The app already has Walk now screens behind a switch (`WALK_NOW = false`), running on a simulated partner; connecting them to the server is next. | Built Dec 4 |
| Everything else on the CAMINO list | "The rest I agree on all", to be worked out with Duet. | Charlie (turn 179) |

## Left on paper on purpose

- **Location postcards** (open item 3). Charlie's call: rough location checked on the phone, or they type a city. Not built, because it changes the "No GPS, ever" line on the landing and in the privacy policy. Before code: new landing copy (for example "Only your city, only if you say so"), a privacy policy section, and the Permissions-Policy header opened for this one screen. Typing a city needs none of that and could ship first.
- **Partner offers** (open item 4). Involves outside businesses and rules for keeping them tasteful. Needs Charlie.

## Still open

- **Legal pages**: entity name, contact email and a lawyer's review (see `LAUNCH-CHECKLIST.md`).
- **Real sign-in** (open item 8): the app side is built; switching each provider on needs accounts only Charlie can open (`LAUNCH-CHECKLIST.md` has the steps).
- **Walk now in the app**: the server is ready and the screens exist behind `WALK_NOW`; they still run on a simulated partner.
- **Keeper subscription**, native iPhone app, Live Activity, App Store paperwork, beta switch off, test data wipe: see the CAMINO list, items 14 to 22.
