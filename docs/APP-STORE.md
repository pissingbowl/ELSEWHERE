# Elsewhere: App Store listing draft

Draft, Dec 4, 2026. Nothing here has been entered anywhere. App Store Connect needs the Apple Developer Program first (US$99/year, Charlie's to enroll), and the seller name it shows comes from that enrollment: an LLC needs a D-U-N-S number, an individual enrollment shows Charlie's own name.

Character limits are Apple's; counts are given where they're tight. Check every claim against the build you submit: anything listed here that the build doesn't do is a rejection risk (guideline 2.3.1).

## Identity

| Field | Draft | Notes |
|---|---|---|
| App name | **Elsewhere** | 30 max. If taken, "Elsewhere: Walk Together" (24). |
| Subtitle | **Walk alone, with company** | 30 max, 24 used. Or the headline Charlie picks in `config.js`, if it fits. |
| Bundle ID | `com.liminaloddities.elsewhere` | Pick, reversible until the first upload. Same ID is in `capacitor.config.json` on branch `ios`. |
| SKU | `ELSEWHERE-IOS-1` | Private, any string. |
| Primary category | Health & Fitness | |
| Secondary category | Lifestyle | |
| Price | Free, with in-app purchases | |
| Availability | All territories Apple lists, or start with US only | Charlie's call. |
| Support URL | `https://<domain>/` until there's a help page | Required. Needs the real domain and support email (`config.js`). |
| Marketing URL | `https://<domain>/` | Optional. |
| Privacy Policy URL | `https://<domain>/privacy.html` | Required. |
| Copyright | `2026 <legal entity name>` | Needs the entity. |

## Promotional text (170 max, changeable without review)

> Somewhere else, a stranger is walking too. Your steps and theirs fill the same postcard. December brings snow globes to your cabinet.

(143)

## Description (4,000 max)

> Elsewhere pairs you with one stranger, somewhere else, and adds your steps together.
>
> You never learn each other's real names. You walk under trail names, and your miles go toward the same road: the Eiffel Tower, the Titanic, Machu Picchu, places most people only read about. Reach one together and a postcard arrives with both your trail names on it.
>
> You can send a nod. That's the whole conversation. It turns out to be enough.
>
> WHAT YOU GET
> • A Trailmate: one stranger, walking the same road as you, wherever they are.
> • A cabinet that fills as you walk, in the style you like, from jars to snow globes.
> • Postcards from every landmark you reach together, kept on your account.
> • Local postcards: tell Elsewhere which city you're walking in, walk a mile there, and that city's postcard arrives.
> • Everyone, together: every walker's miles in one shared total.
> • Steps from Apple Health, counted for you.
>
> WHAT IT NEVER DOES
> • No location. Elsewhere never asks where you are.
> • No chat, no photos, no profiles, no followers.
> • No ads and nothing sold about you.
>
> KEEPER
> Keeper is the paid tier: Keeper styles for your cabinet, full postcards, a permanent postcard collection, seasonal journeys, unlimited friends, walking toward each other and walking home.
> • Monthly: $2.99
> • Yearly: $19.99
> • Lifetime: $49.99, one payment
> Monthly and yearly renew automatically until you cancel in your Apple ID settings, at least 24 hours before the period ends. Payment is charged to your Apple ID when you confirm.
>
> For adults 18 and older.
>
> Terms: https://<domain>/terms.html
> Privacy: https://<domain>/privacy.html

Before submitting: cut any line the shipped build doesn't support. As of Dec 4, check Walk now (not in this draft on purpose, because production keeps it off), "walk toward each other" and "walk home" (Keeper features listed in the app; confirm they work, or drop them), and Apple Health (only true once the iPhone app reads HealthKit, branch `ios`).

## Keywords (100 max, commas, no spaces)

`walking,steps,pedometer,stranger,walk together,postcards,step counter,motivation,daily walk,companion`

(99)

## What's New (first version)

> The first Elsewhere for iPhone.

## Screenshots

Required: 6.9-inch iPhone (1320 × 2868 or 1290 × 2796), up to 10. iPad only if the app ships on iPad (Capacitor's default is iPhone and iPad; `docs/IOS.md` sets iPhone only to skip this).

Suggested five, in order, each with one line of caption above the phone:
1. The cabinet filling, Wren & Reed. "Somewhere else, someone is walking too."
2. Next on the road, a landmark close. "Your steps and theirs, one road."
3. A postcard with two trail names. "Reach it together and a postcard arrives."
4. The nod. "One nod. That's the whole conversation."
5. Snow globes or another style. "Make the cabinet yours."

Take them from the iPhone build on a simulator (Xcode, on a Mac), not from the web app, so the status bar and safe areas are right.

## In-app purchases (App Store Connect > Monetization)

One subscription group, **Keeper**, with two auto-renewable subscriptions, plus one non-consumable for lifetime. The product IDs must match `ios/StoreKit/Products.swift` and `Elsewhere.storekit` on branch `ios`.

| Product ID | Type | Price | Display name | Description (55 max) |
|---|---|---|---|---|
| `com.liminaloddities.elsewhere.keeper.monthly` | Auto-renewable, 1 month | $2.99 | Keeper, monthly | Keeper styles, full postcards and more. |
| `com.liminaloddities.elsewhere.keeper.yearly` | Auto-renewable, 1 year | $19.99 | Keeper, yearly | Keeper styles, full postcards and more. |
| `com.liminaloddities.elsewhere.keeper.lifetime` | Non-consumable | $49.99 | Keeper for life | Keeper, once, for as long as Elsewhere runs. |

Each needs a review screenshot of the purchase screen. Selling subscriptions also needs the Paid Apps agreement signed and banking and tax info filled in (Charlie's, in App Store Connect > Business).

Apple requires a **Restore Purchases** button (built on `ios`, in Settings) and, for subscriptions, the price, period, auto-renewal terms and links to the Terms and Privacy Policy on the purchase screen itself (guideline 3.1.2).

## App Privacy ("nutrition label")

Answered from privacy.html as it stands on `launch-web`. "Collected" means it leaves the phone. Everything Elsewhere collects is linked to the account, used only to make the app work, and never used for tracking.

**Does this app collect data?** Yes.

**Tracking:** No. No advertising IDs, no data shared with data brokers, no ads.

| Apple category | Data type | Collected? | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|---|
| Contact Info | Email Address | Yes, only if they sign in with Apple, Google, Facebook or email | Yes | No | App Functionality |
| Contact Info | Name | No. A sign-in may send one; Elsewhere doesn't keep or show it. Confirm against the sign-in code before answering. | | | |
| Health & Fitness | Fitness | Yes: daily miles, steps during a Walk now walk | Yes | No | App Functionality |
| Health & Fitness | Health | No. Only steps and distance are read from Apple Health, which Apple classes as fitness. | | | |
| Identifiers | User ID | Yes: account ID | Yes | No | App Functionality |
| Identifiers | Device ID | Yes, if they allow notifications: the push token (branch `ios`). Apple doesn't say plainly whether push tokens count; declaring it is the safe answer. | Yes | No | App Functionality |
| User Content | Other User Content | Yes: reports and their notes, chosen parting lines, shared walks | Yes | No | App Functionality |
| User Content | Customer Support | Yes, once a support email exists and they write | Yes | No | App Functionality |
| Purchases | Purchase History | Only if the server records Keeper. Today Keeper is checked on the phone through StoreKit and nothing is sent; answer No until that changes. | | | |
| Location | Precise / Coarse | No. A typed city stays on the phone; an earned local postcard shows a city name, which Apple doesn't count as location data. Confirm with the lawyer. | | | |
| Contacts, Photos, Browsing, Search, Diagnostics, Usage Data, Financial Info, Sensitive Info, Other | | No | | | |

Stays on the phone and isn't "collected": birth date, height, units, home city, the typed city and miles walked there, friends list, letters, display settings.

If crash reporting or analytics are ever added, this changes (Diagnostics, Usage Data).

**Account deletion:** Apple requires apps with accounts to let people delete them in the app (guideline 5.1.1(v)). Settings > Delete my account already does this.

**Sign in with Apple:** required by guideline 4.8 because Google and Facebook sign-in are offered. It's built; it needs the Apple Developer account to switch on.

## Age rating

Target: **18+**, matching the Terms and the age check in the app.

App Store Connect asks a questionnaire (violence, mature themes, gambling and so on). Elsewhere's honest answers are all "None" or "No", which on their own produce a low rating. The questionnaire includes:
- **User-generated content / messaging:** No free-form messaging. Trail names and parting lines are picked from fixed lists, and nods carry no words. Answer No, unless a later version adds typed text.
- **Age assurance / parental controls:** Elsewhere checks age with a birth date that stays on the phone and the server refuses accounts that haven't confirmed 18+.

Then set the rating to 18+ with the option to apply a higher age rating than the questionnaire calculates. Check the exact wording in App Store Connect when filling it in, since Apple revised the age ratings in 2025.

## App Review notes (private to Apple)

> Elsewhere pairs walkers anonymously and adds their steps together. To review without waiting for real walking:
> 1. Open the app, confirm 18+, and choose "Start on this phone only". No sign-in is needed.
> 2. Steps come from Apple Health once allowed. On a simulator, Settings > Prototype tools adds miles. [Confirm this panel exists in the review build, or give a demo account instead.]
> 3. Keeper is in Settings; the sandbox StoreKit configuration covers all three products. Restore Purchases is in Settings.
> The app never asks for location. Users are 18+.
> Contact: [support email]

A demo account is the safer route if the review build hides the prototype tools.

## Before submitting, from the CAMINO list

- Keeper price confirmed ($2.99 / $19.99 / $49.99 as drafted).
- Beta switch off in the build that ships.
- Test data wiped from the database (Charlie's yes, at the time).
- TestFlight first, with at least a few walkers on two phones.
- Retire the old beta (the-long-walk-mocha) after the App Store version is live.
