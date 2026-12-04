# Elsewhere: what's left before real sign-in and the App Store

Written Dec 4, 2026. Everything here needs Charlie (accounts, money, terms or a dashboard toggle the tools can't reach).

## Fill in before anyone outside the beta sees the legal pages
- Legal entity name (privacy.html, terms.html: marked with a highlighted placeholder).
- A contact email for privacy and support requests (same pages).
- Have a lawyer read privacy.html, terms.html and cookies.html. They're drafts written from how the app actually works today.

## Supabase dashboard (project xsqcdpjitpxzsvzvrqbx), Authentication
- Turn on leaked password protection (Security advisor flags it).
- Consider turning off "Allow new users to sign up" for email/password. The join edge function makes device accounts with the service key, so the app keeps working; the database already refuses walkers who sign up directly without the adult check.

## Real sign-in (so a walk survives a lost phone)
The app side is built (branch `signin`). Each sign-in button appears on its own as soon as its provider is switched on in Supabase; nothing shows until then, so merging changes nothing for walkers.

What switches each one on, all under Supabase > Authentication:
1. **URL configuration first.** Site URL = https://elsewhere-seven-zeta.vercel.app (or the real domain later). Redirect URLs: add `https://elsewhere-seven-zeta.vercel.app/**` and `https://elsewhere-*-charlie-hilbrants-projects.vercel.app/**` for previews. Without this, providers send people back to the wrong place.
2. **Google:** a Google Cloud OAuth client (type: web application, free). Authorized redirect URI: `https://xsqcdpjitpxzsvzvrqbx.supabase.co/auth/v1/callback`. Paste the client ID and secret into Providers > Google.
3. **Facebook:** a Meta developer app with Facebook Login (free; needs a privacy policy URL, use /privacy.html). Same callback URI. Paste app ID and secret into Providers > Facebook. Ask only for `email` and `public_profile`.
4. **Apple:** Apple Developer Program (US$99/year), then a Services ID, a Sign in with Apple key, and the same callback URI. Enter under Providers > Apple.
5. **Email codes:** a custom SMTP sender (Resend, Postmark and similar have free tiers), under Authentication > Emails > SMTP. Then edit the Magic Link template so the email shows the code: add `{{ .Token }}`. Then set `EMAIL_CODES = true` in api.js (one line; ask Claude). Supabase's built-in sender only reaches project team members, which is why email stays off until then.
6. **Manual identity linking:** Authentication > Sign In / Providers > "Allow manual linking". This lets people who started "on this phone only" add Apple, Google or Facebook from Settings and keep their walk.
7. **Leaked password protection** on (Security advisor flags it).

Known limit: a sign-in started from the Home Screen version on iPhone may finish in Safari instead of the Home Screen app. The walk still lands on the account; they open the Home Screen app and sign in once more. The App Store version fixes this.

## Merging tonight's work (Dec 4)
Everything built overnight is on one branch, **`tonight`**, which already contains main. Open a pull request for it here and merge:
https://github.com/pissingbowl/ELSEWHERE/compare/main...tonight

It holds sign-in (`signin`), the name quiz (`name-quiz`), the landing page (`landing`), the Walk now server plus finish-leg undo and support reconnect (`walk-now`), and this checklist and the decisions log (`decisions-log`). The separate branches stay in case you'd rather merge them one at a time; `walk-now` and the others touch the same lines of app.js, which `tonight` has already sorted out.

It also has the Walk now screens talking to the server, switched on only in previews: elsewhere-seven-zeta.vercel.app keeps Walk now off after the merge. To try it, open two previews on two phones and start a walk on both. To switch it on for everyone, change the `WALK_NOW` line in app.js (ask Claude).

PR #2 (six new display styles) is separate and can go in before or after.

All database changes are already live and backward compatible, so merging only changes what elsewhere-seven-zeta.vercel.app shows. The beta at the-long-walk-mocha.vercel.app keeps working either way.

## Support
- Pick the address walkers write to for help (undo after ten minutes, a lost phone, a report). The legal pages already need one; the same address can serve both.
- Who's an admin: Settings > Admin appears only for walkers with `is_admin` set. Reconnecting a leg, reviewing reports and the support log all sit behind it.

## Decisions waiting on copy
- **Location postcards**: the typed-city version is built on branch `launch-web` (see DECISIONS). Rough location checked on the phone still needs new landing and privacy wording first, because the landing says "No GPS, ever."
- **Walk now retention**: set to 30 days on `launch-web` (see below). The privacy policy on that branch already says so.

## Branch `launch-web` (Dec 4)
Preview first, merge on Charlie's word. What it needs from him, in the order it bites:
1. **Pick the headline.** `config.js`, the `TAGLINE` line. "Nobody walks alone." stays until he picks; three others sit commented out underneath. One line changes the landing page, the Walk now card and the foot of every shared postcard picture.
2. **The real domain**, once bought and added to the Vercel project:
   - `config.js`: `DOMAIN` (without https://).
   - Supabase > Authentication > URL configuration: Site URL and a redirect URL for the new domain (`https://yourdomain.com/**`).
   - The join function: set the `SITE_ORIGIN` secret to `https://yourdomain.com` and redeploy `join`. Until then, sign-up from the new domain is refused.
   - Each sign-in provider that lists allowed domains (Google's authorized JavaScript origins, Apple's Services ID domains, Facebook's app domains).
3. **Support email**: `config.js`, `SUPPORT_EMAIL`. Fills both legal pages, the privacy card in Settings and the finish-leg help line.
4. **Legal entity name**: `config.js`, `ENTITY`. Fills privacy.html and terms.html.
5. **Apply the retention migration** (`supabase/migrations/20261204090000_walk_now_retention.sql`) in the same go as the merge, because the privacy policy on this branch promises it. It schedules itself nightly if pg_cron is switched on (Database > Extensions); otherwise run `select private.purge_walk_now();` by hand or ask Claude to schedule it. The days live in one row: `update private.app_settings set value = '60' where key = 'walk_now_keep_days';`.
6. **Lawyer**: the privacy policy now also covers local postcards (the city shows on a saved postcard) and the 30-day Walk now rule.

## Before merging this branch to main
- Merging ships to elsewhere-seven-zeta.vercel.app. The database changes are already live and backward compatible, so the-long-walk-mocha.vercel.app keeps working either way.
