# Account emails

Supabase writes these three emails and Resend delivers them, so they’re pasted into Supabase by hand. The live project is the one that matters; the dev project can have them too.

In Supabase, open **Authentication → Emails → Templates**. For each one, set the subject, replace everything in the message body with the file’s contents, and save.

| Template in Supabase | Subject | File |
|---|---|---|
| Confirm sign up | Confirm your email for schedulefa.st | `confirm-sign-up.html` |
| Magic link or OTP | Your schedulefa.st sign-in link | `sign-in-link.html` |
| Reset password | Choose a new schedulefa.st password | `reset-password.html` |

Don’t edit these files. The words are in `app/src/lib/email/account.ts` and the design is in `app/src/lib/email/layout.ts`, shared with the booking emails. After changing either, run `npx vitest run --project unit -u` in `app` and paste them in again. The tests fail if the files are out of date.
