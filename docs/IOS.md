# Elsewhere for iPhone: what's built, and what's left for a Mac

Written Dec 4, 2026 on branch `ios`, which starts from `launch-web`. Everything here was written on Linux, where Xcode doesn't run, so **none of the Swift has been compiled yet**. Expect a few small fixes the first time Xcode builds it.

## How it's put together

The iPhone app is the same web app, wrapped with [Capacitor](https://capacitorjs.com) 8. `npm run build` makes `dist/`, and `npx cap sync ios` copies it into the Xcode project. The web version on Vercel doesn't change: `native.js` checks whether it's running inside the app, and on the web it does nothing and never loads the Capacitor code.

| Piece | Where | Status |
|---|---|---|
| Capacitor project | `capacitor.config.json`, `ios/App` | Generated. Bundle ID `com.liminaloddities.elsewhere`, iPhone only, portrait only. |
| JS bridge | `native.js`, wired into `app.js` | Done and tested in a simulated app on Linux. |
| Apple Health | `ios/App/App/Plugins/HealthPlugin.swift` | Written. Reads today's steps and walking distance on every open and on "Update from Apple Health". Settings swaps the Shortcut instructions for a short Health card. |
| Keeper (StoreKit 2) | `ios/App/App/Plugins/KeeperPlugin.swift`, `ios/App/App/Elsewhere.storekit` | Written. Monthly $2.99, yearly $19.99, lifetime $49.99, Restore Purchases, Manage subscription. The Keeper sheet shows Apple's prices and the renewal terms Apple requires. The web's "Keeper (preview)" switch is hidden in the app. |
| Walk now Live Activity | `ios/App/App/Plugins/WalkActivityPlugin.swift`, `ios/App/App/WalkAttributes.swift`, `ios/App/WalkWidget/` | Stub written: Lock Screen and Dynamic Island show both trail names, steps, nods and the walk's running time. The widget **target** has to be created in Xcode (step 5). |
| Push for nods | Capacitor push plugin, `AppDelegate.swift`, `supabase/migrations/20261204100000_push_tokens.sql`, `supabase/functions/push-nod` | App side written; server side written, **not applied or deployed**. |
| Sign-in with Apple, Google, Facebook | | **Not done for the app yet**, so the app hides those buttons. See "Sign-in inside the app" below. "Start on this phone only" works. |

## On the Mac, once

1. Install Xcode from the App Store (free), open it once to finish setup, and install Node 22 or newer.
2. Clone and build:
   ```
   git clone https://github.com/pissingbowl/ELSEWHERE.git
   cd ELSEWHERE
   git checkout ios
   npm install
   npm run build
   npx cap sync ios
   npx cap open ios
   ```
3. In Xcode, select the **App** target > **Signing & Capabilities**: pick the team from the Apple Developer account. Then use **+ Capability** to add **HealthKit**, **Push Notifications** and **In-App Purchase**. (The entitlements file already lists the first two; Xcode needs the capabilities switched on against the team so the provisioning profile matches.)
4. **Scheme** > Edit Scheme > Run > Options > **StoreKit Configuration**: choose `Elsewhere.storekit`. This lets Keeper purchases work in the simulator and on a cable-connected phone before anything exists in App Store Connect. Nothing is charged.
5. **Add the Live Activity widget:** File > New > Target > **Widget Extension**, name it `WalkWidget`, untick "Include Configuration App Intent", tick **Include Live Activity**. Xcode makes its own sample files: delete them, then drag in the three files from `ios/App/WalkWidget/` (`WalkWidgetBundle.swift`, `WalkLiveActivity.swift`, `Info.plist`). Select `ios/App/App/WalkAttributes.swift` and, under Target Membership on the right, tick **WalkWidget** as well as App. Set the widget's deployment target to iOS 16.2 and its bundle ID to `com.liminaloddities.elsewhere.WalkWidget`.
6. Build and run on the simulator (Product > Run). Fix whatever the compiler flags; the likely spots are noted below.
7. Run on a real iPhone (cable, or the same Wi-Fi with Developer Mode on). Health and Live Activities need a real phone; Health in the simulator has no data.

## Things to check on the first build

- **Swift strictness:** if Xcode complains about `Task` capturing `call` across actors in `KeeperPlugin` or `WalkActivityPlugin`, set the App target's Swift language mode to 5 (Build Settings > Swift Language Version), or mark the plugin classes `@MainActor`.
- **`product.purchase()`**: newer iOS versions prefer `purchase(confirmIn: scene)`. If Xcode warns, pass the window scene the same way `manage` finds it.
- **The service worker** isn't registered inside the app (Capacitor's `capacitor://` origin doesn't support one); that's intentional.
- **Motion steps on Walk now** still come from the motion sensor, as on the web. HealthKit live step updates during a walk could replace that later.

## Server pieces (each needs Charlie's go)

1. **The join function needs the app's origin.** `supabase/functions/join/index.ts` on this branch accepts `capacitor://localhost`. Deploy `join` from this branch before the first TestFlight build, or "Start on this phone only" is refused inside the app.
2. **Push tokens:** apply `supabase/migrations/20261204100000_push_tokens.sql`.
3. **APNs key:** in the Apple Developer account, Certificates, Identifiers & Profiles > Keys > +, tick Apple Push Notifications service, download the `.p8` (it downloads once).
4. **push-nod secrets** (Supabase > Edge Functions > Secrets): `PUSH_HOOK_SECRET` (any long random string), `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY` (the .p8 contents), `APNS_TOPIC` = `com.liminaloddities.elsewhere`, `APNS_ENV` = `sandbox` for builds run from Xcode, `production` for TestFlight and the App Store.
5. Deploy `push-nod` with JWT verification off.
6. **Two Database Webhooks** (Supabase > Database > Webhooks > Create): on `public.nods`, event Insert, type Supabase Edge Functions, function `push-nod`, HTTP header `x-push-secret` = the same secret. Then the same for `public.live_nods`.

Notifications are silent while the app is open (the app already shows the nod on screen), and arrive normally when it's closed or in the background.

## Sign-in inside the app

Apple, Google and Facebook sign-in currently send people back to the website address, which an app can't receive. Before they work in the app:
- **Sign in with Apple** should use the native Apple sheet (a small plugin calling `ASAuthorizationController`, then `signInWithIdToken` in Supabase). Apple expects the native sheet in an iPhone app, and guideline 4.8 requires Sign in with Apple whenever Google or Facebook sign-in is offered.
- **Google and Facebook** need a custom URL scheme (for example `elsewhere://auth`), added to Info.plist and to Supabase's redirect URLs, plus Capacitor's Browser and App plugins to open the provider and catch the return.

Until then the app hides the provider buttons and offers "Start on this phone only" (a reversible pick in `loadProviders`, app.js). Building native sign-in is the next iPhone task, once the Apple Developer account exists.

## App Store Connect (Charlie's, after enrolling)

- Create the app record with bundle ID `com.liminaloddities.elsewhere` (register it first under Identifiers, with HealthKit, Push Notifications and In-App Purchase ticked).
- Create the three Keeper products with the IDs in `docs/APP-STORE.md`. They must match `native.js`, `KeeperPlugin.swift` and `Elsewhere.storekit`.
- Sign the Paid Apps agreement and add banking and tax details, or the products never load outside the StoreKit test file.
- Archive (Product > Archive), upload, and invite testers in TestFlight.
- The listing, privacy answers and age rating are drafted in `docs/APP-STORE.md`.

## App icon and launch screen

Capacitor's placeholders are still in `ios/App/App/Assets.xcassets`. The app needs a 1024 × 1024 icon (no transparency) in `AppIcon.appiconset`; Xcode makes the smaller sizes. The splash is a plain image set; a white background (the app's `--bg`) with the mark in the middle is enough.
