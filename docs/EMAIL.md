# Email in Elsewhere

Three things use email, all on branch `email-signin`:

1. **Sign in with an emailed code.** "Email me a code" on the sign-in screen. Supabase sends the code.
2. **Add an email in Settings.** A walker whose account lives on their phone types an email, gets a code, and from then on a code at that address picks up the walk on any phone. The phone's own sign-in switches to the new address.
3. **One email when a Trailmate arrives.** A switch in Settings, shown only once the account has a real email. When a pair is made, a row is queued for each side that switched it on, holding only the other walker's trail name. The `notify` edge function sends it through Resend and marks it sent. Queue rows are deleted after a week.

## What has to happen before it goes live

None of this is done yet. Each step is Charlie's.

1. **A sender domain.** Real inboxes need a domain verified with the mail service (SPF and DKIM records). Either the Elsewhere domain once bought, or a subdomain of one he already owns.
2. **A Resend account** (or any SMTP service). Verify the domain there, make an API key.
3. **Supabase custom SMTP.** Authentication → Emails → SMTP settings: host `smtp.resend.com`, port 465, user `resend`, password = the API key, sender = an address on the verified domain. Without this, Supabase's built-in mailer only reaches the project team's own addresses.
4. **Email templates.** In Authentication → Emails, the Magic Link and Change Email Address templates need `{{ .Token }}` in them so the email shows the six-digit code the app asks for.
5. **Secure email change off.** Authentication → Providers → Email → "Secure email change" must be off. With it on, Supabase also asks the old address to confirm, and a phone-only account's old address can't receive mail.
6. **Sign-ups, for brand-new walkers by email.** Sign-ups are off today (device accounts are made by the `join` function). With sign-ups off, an emailed code only works for an email already on an account; a new walker is told to start on the phone and add the email in Settings. Turning sign-ups on lets new walkers start by email, and also lets anyone create an account through Supabase's API directly; the walk itself still needs the adult agreement.
7. **Apply the migration** `20261205210000_trailmate_email.sql` and **deploy the function** `notify` (verify_jwt on), then set its secrets: `RESEND_API_KEY`, `MAIL_FROM` (for example `Elsewhere <hello@yourdomain.com>`), `SITE_URL`. Until the secrets are set it sends nothing.
8. **Merge `email-signin`.** `EMAIL_CODES` is on in that branch, and the email option appears wherever Supabase's email provider is on, which it already is, so merge only after steps 1-5.

## What the Trailmate email says

Subject: Your Trailmate is here

> Your Trailmate is here. They walk as **[trail name]**.
>
> Open Elsewhere to see the cabinet you'll fill.
>
> You asked for one email when a Trailmate arrives. Switch it off any time in Elsewhere's Settings.
