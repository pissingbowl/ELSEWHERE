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
Needs, in this order:
1. Sign in with Apple: Apple Developer Program enrollment (US$99/year), then a Services ID and key, entered under Supabase Auth > Providers > Apple.
2. Google: a Google Cloud OAuth client (web), entered under Providers > Google.
3. Email codes: a custom SMTP provider (Resend, Postmark, etc.). Supabase's built-in sender only mails project team members.
4. Supabase Auth > URL configuration: Site URL = the production address; add the Vercel preview pattern to redirect URLs.
5. Turn on manual identity linking, so an existing device account can link Apple/Google instead of starting over.
6. Turn off "Secure email change" or the device accounts (whose placeholder addresses end in .invalid) can't attach a real email.

Once those exist, the client work is: a "Keep your walk" screen in Settings that links the current device account to Apple/Google/email (supabase.auth.linkIdentity / updateUser), a sign-in path on the welcome screen for a returning walker, and the 18+ confirmation carried into ensure_walker (already enforced server-side: non-device accounts must pass adult=true and the Terms version).

## Before merging this branch to main
- Merging ships to elsewhere-seven-zeta.vercel.app. The database changes are already live and backward compatible, so the-long-walk-mocha.vercel.app keeps working either way.
