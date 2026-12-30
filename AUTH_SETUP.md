# LinkedHub email-token authentication setup

The app uses the active LinkedHub Supabase project and the pinned `@supabase/supabase-js` browser SDK. It supports email + password login, name + email + password registration, six-digit signup verification, and six-digit password-recovery verification. It does not use phone numbers or magic-link redirects.

## Required Supabase Auth email templates

In **Supabase Dashboard → Authentication → Email Templates**, configure all relevant templates to show the numeric token and remove any clickable confirmation URL:

- **Confirm signup**: include `{{ .Token }}`.
- **Magic link / OTP**: include `{{ .Token }}` (do not include `{{ .ConfirmationURL }}`).
- **Reset password**: include `{{ .Token }}` (do not include `{{ .ConfirmationURL }}`).

Example body:

```html
<h2>Your LinkedHub verification code</h2>
<p>Enter this six-digit code in LinkedHub:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:8px">{{ .Token }}</p>
<p>If you did not request this code, you can ignore this email.</p>
```

Keep email confirmations enabled. Signup uses `verifyOtp({ email, token, type: 'signup' })`; password recovery uses `verifyOtp({ email, token, type: 'recovery' })`, then `updateUser({ password })`.

## Email delivery before production

Configure a custom SMTP provider in **Authentication → SMTP Settings** and verify sender/domain authentication. The built-in mail service is intended for limited testing and is not a production delivery guarantee. Set appropriate OTP expiry and request rate limits in Auth settings. Do not put a service-role key in the browser; this app uses only the publishable key.

## Current data scope

The existing `public.profiles` table has RLS enabled and an `auth.users` insert trigger that creates a profile using `raw_user_meta_data.full_name`. Authentication now protects the client UI, but existing messages, groups, feed content, and media are still the current local-prototype data model unless their existing database-backed workflows are separately wired and verified. Do not treat this login layer alone as proof that all app data is private or synchronized across devices.
