# Elsewhere: decisions log

What's been decided, who decided it, and what's still open. Picks marked **(pick, reversible)** were made overnight on Dec 4, 2026 so work could keep moving; Charlie can reverse any of them. This file feeds the rules doc ("Elsewhere rules") the next time it's updated.

## Decided

| Area | Decision | Source |
|---|---|---|
| Name | The app is **Elsewhere** (formerly The Long Walk). Paired walkers are **Trailmates**. Brand: Liminal Oddities. | Charlie |
| Who can walk | Adults only, 18+. Checked on the age screen (birth date stays on the phone) and enforced on the server: `ensure_walker` refuses a non-device account without `adult = true`, and the account records `adult_confirmed_at`. | Built Dec 4 |
| Consent | Starting a walk means agreeing to the Terms and Privacy Policy. The server records the Terms version (`2026-12-04`) and time. A new Terms version can ask again through `accept_terms`. | Built Dec 4 |
| Location | **No GPS, ever.** The app never asks for location. The browser is barred from it too (`geolocation=()` in the Permissions-Policy header). | Landing page promise |
| Cookies | No cookies at all. Three localStorage keys: `longwalk.v1` (the walk on this phone), `longwalk.acct` (this phone's account), `longwalk.auth` (the signed-in session). | Built Dec 4 |
| Postcards | Saved to the account, so a new phone or a reinstall keeps every one (`save_postcards` / `my_postcards`). | Built Dec 4 (open item 9) |
| Journal tab | Renamed **Postcards**. | Built Dec 4 (open item 12) |
| Safety | **Report or block** a Trailmate: pick a reason, add a note, the leg ends at once, the two are never paired again, and the Trailmate isn't told. Admins review reports in Settings. | Built Dec 4 (part of open item 18) |
| Your data | **Download my data** in Settings gives one file with everything from the server and the phone. **Delete my account** erases it. | Built Dec 4 |
| Sign-in providers | Apple, Google and email link at launch; Facebook later. **(pick, reversible)** | Open item 2, CAMINO recommendation |
| Trail names | Assigned names for the first week; after week one, Trailmates name each other. **(pick, reversible; not built yet)** | Open item 1, CAMINO recommendation |
| Landing layout | Keep the live-walk phone screen on the right and the sign-in under the headline, as in the canvas. **(pick, reversible)** | Open item 6 |
| Walk now | The lead feature. Order of who you walk with: your Trailmate if they're out, then a stranger who's out, then a recorded walk, always labeled as a recording. Nods are capped at 5 a day per walk. | CAMINO plan |

## Left on paper on purpose

- **Location postcards** (open item 3). Any version that reads location, even rough and on the phone only, breaks the "No GPS, ever" line. Needs Charlie's call and new landing copy before any code.
- **Partner offers** (open item 4). Involves outside businesses and rules for keeping them tasteful. Needs Charlie.

## Still open

- **Next six display styles** (open item 5). A separate branch, `styles-wave-2`, adds ornaments, lava lamps, kites, paper boats, gardens and hourglasses. It isn't merged.
- **Legal pages**: entity name, contact email and a lawyer's review (see `LAUNCH-CHECKLIST.md`).
- **Real sign-in** (open item 8) waits on Apple, Google and email-sending accounts that only Charlie can open.
- **Keeper subscription**, native iPhone app, Live Activity, App Store paperwork, beta switch off, test data wipe: see the CAMINO list, items 14 to 22.
