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

## Before merging this branch to main
- Merging ships to elsewhere-seven-zeta.vercel.app. The database changes are already live and backward compatible, so the-long-walk-mocha.vercel.app keeps working either way.
