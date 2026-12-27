# schedulefa.st → lifetime-license scheduling product: audit and plan

## Progress

- **2026-12-24: Google Meet test passed.** The permissions the app already asks for can create Meet links, so Google verification can be submitted without waiting for the rest of the build.
- **2026-12-24: step 1 built (D-077), not deployed.** Personal accounts, one-screen sign-up with a ready-made 30-minute meeting, `schedulefa.st/<name>` links, any time zone, and coaching hidden for new accounts. `businesses` also got a `kind` column (personal or business), which this audit didn't plan for.
- **2026-12-24: step 2 built (D-078), not deployed.** Google Meet: each booking gets its own link, which stays the same when it's moved. Tried on dev with a real booking: booked, moved and cancelled.
- **2026-12-24: step 3 built (D-079), not deployed.** Limits on spam bookings, a private confirmation page, fewer calls to Google, and reminders that are tried again. Closes launch blockers 3 (captcha left out), 5 and 6 in §14. Tried on dev as a guest. Pages opened at the same moment no longer queue for one database connection (D-080); this needs port 6543 in production’s `DATABASE_URL`. The database connection is now encrypted (D-081).
- **2026-12-24: step 4 built (D-082), not deployed.** Upcoming, past and cancelled bookings, a page for each booking with cancelling and a message to the guest, and duplicating and archiving event types. Tried on dev, with a real booking cancelled from its new page. Left for later from task 7 and 8 of M2: picking a new time as the host, searching bookings, a daily limit, and asking for a phone number.
- **2026-12-24: step 5 built (D-083), not deployed.** Pro for $49 once: checkout, a Plan page in Settings, the Free limits, and refunds. Bought and refunded on dev in Stripe’s test mode, with real webhooks. Closes launch blocker 2 in §14. Going live needs Stripe’s live keys and a webhook endpoint for our own account (`app/README.md`). Left out: brand colour, and the terms don’t mention Pro yet (step 6).
- **2026-12-24: step 6 built (D-084), not deployed.** Password reset, account deletion, a bookings download, security headers, a new landing page and draft legal pages that cover Pro. Closes launch blockers 7 and 8 in §14, and the code part of 11; the legal pages still need a lawyer. Tried on dev, including deleting a throwaway account with a photo, a booking and an unpaid Stripe checkout; nothing of it was left in the database or storage. Not tried: saving a new password, and deleting an account with Google or Zoom connected or a paid subscription. The reset email needs its template changed in Supabase (`docs/ROADMAP.md`).
- **2026-12-24: steps 1 to 6 deployed** (commit `bcb7d97`).
- **2026-12-24: coaching turned off everywhere (D-085), deployed** (commit `f8f9c2a`). It was still on for businesses from before the pivot.
- **2026-12-24: team seats built (D-086), not deployed.** Teams pay once: $49 for the first person, $39 for each one after. Solo and the monthly plans are gone, and paid bookings moved into Pro. Seats bought, added and refunded on dev in Stripe’s test mode, with real webhooks. The landing page now has a section and a price for teams, and lists paid bookings under Pro. Its Team button leads to a “Set up your team” screen after sign-up, tried on dev with a new account.
- **2026-12-26: coaching code removed (D-136), not deployed.** Its tables and columns are still in the database, for a later migration.

## Context

You asked for an audit of this repository before pivoting from a coaching platform to a general Calendly/TidyCal-style scheduler sold as a one-time lifetime license. This is analysis only: no code, schema, migration or deployment changes.

The evidence comes from:
- three read-only code audits (scheduling core; schema, auth, billing and infra; coaching coupling);
- spot checks I made myself (booking confirmation page, guest time-zone validation, reminder claiming, public page photo);
- `docs/ROADMAP.md` and `docs/PRODUCT_PLAN.md` (decision log D-001…D-076);
- what we built and tested together in this session.

**Verified** means someone read the code. **Assumption** means it wasn't checked against code or a live system.

**The key finding.** This is not a coaching app that happens to schedule. schedulefa.st was built as a Calendly-style scheduler first (phase 2: D-049, D-056–D-066), and the coaching product was layered on top (phases 3–4).
- The general scheduling core already exists and is the strongest part of the codebase.
- Coaching is about 47% of `src` (roughly 10.9k of 23k lines). It is mostly separable, but it reaches into `lib/booking/server.ts` and the `bookings` table.

---

## 0. Direct answers

**How much existing work can be reused?**
- The general scheduling core and shared infrastructure are about 53% of the code (roughly 12k lines). About 90% of that is reusable as-is or with small changes: slot engine, double-booking guard, public booking, guest manage links, Google Calendar, Zoom, Stripe plumbing, email, auth, RLS and tests.
- About 70% of the proposed MVP requirements already exist (method in §5).
- Coaching (about 11k lines) isn't needed for the MVP but can stay in the codebase, switched off.

**Is refactoring faster than starting from scratch?**
Yes, clearly. Rebuilding this core to the same reliability would take roughly 800–1,000 hours: the DST-tested slot engine, the Postgres exclusion constraint, encrypted OAuth with token refresh, idempotent Stripe events, and RLS tests. Starting over would also throw away progress on Google OAuth verification, the verified domain and email setup, and Stripe Connect. Refactoring gets you to launch in roughly 200–300 hours.

**The five biggest technical obstacles**
1. **Google OAuth verification.** It's external, takes weeks, and blocks public calendar connections.
   - Until Google verifies the app, only an allowlist can connect (`GOOGLE_CALENDAR_OPEN` / `GOOGLE_CALENDAR_TESTERS`, `calendarAllowedFor`).
   - Google Meet is a new capability, so decide on it before submitting. If it needs any scope beyond today's `calendar.events.owned`, adding it after approval would mean verifying again.
2. **The model is built around a business.** `requireWorkspace()` forces every user to create a business, URLs are `/b/<business>/<page>`, and billing is per business. The fix is cheap: create a personal workspace automatically at signup rather than remodelling.
3. **Coaching branches inside the booking core.**
   - About 300 lines of coaching logic sit in `lib/booking/server.ts`: `afterConfirmed`, `sendDueReminders`, `releaseMember`, `processUnpaidReservations`, and the family emails.
   - About 15 coaching columns, a CHECK constraint, an exclusion constraint and RLS policies sit on `bookings`.
   - These are harmless when there's no coaching data, but every change to the core has to keep them working.
4. **Unprotected, unbounded cost on public pages.** Every view of a booking page makes live Google free/busy calls for each host across up to 60 days (`force-dynamic`, no cache). There is no per-IP rate limit and no captcha. With a free plan and viral links, this risks abuse, Google quota exhaustion, and spam sent from your email domain.
5. **Missing pieces for a global, self-serve product.**
   - Hosts can only choose 7 US time zones (`US_TIME_ZONES`, used in 22 places).
   - Paid calls are USD-only.
   - There's no password reset and no account deletion.
   - Legal pages and copy are about minors and families.
   - No lifetime license exists at all.

**Architectural decisions that make the pivot harder**
- `requireWorkspace()` requires a business for everything.
- `bookings` is a mixed table, with coaching CHECK constraints (`bookings_coaching_terms`) and a coaching overlap constraint.
- `lib/booking/server.ts` and `lib/booking/emails.ts` are large modules that mix general and coaching flows.
- Billing CHECK constraints assume subscriptions: `source` is stripe or complimentary, `plan` is solo or team, and a `sub_…` id is required.
- `adminDb()`, a raw Postgres connection that bypasses RLS, is used in 32 files, including every public booking path. Authorization there depends on application code.
- Guest manage-link HMACs use a key derived from `GOOGLE_TOKEN_ENCRYPTION_KEY`, so the two secrets are coupled and the token key can't be rotated without breaking links. That variable is also missing from `.env.example`.
- Production deploys run migrations automatically (`scripts/migrate.mjs`). That's good for speed, but every migration must be additive and safe.

**The absolute minimum commercially viable product**
1. Google sign-in.
2. One screen to pick your link (`schedulefa.st/<you>`), with time zone and hours set by default.
3. An automatic "30-minute meeting" event type with Google Meet.
4. Google Calendar conflict checks.
5. A mobile-friendly booking page.
6. Confirmation and cancellation emails, and guest reschedule/cancel links.
7. A host bookings list (upcoming, past, cancelled).
8. A $49 lifetime Pro via Stripe Checkout: unlimited event types, reminders, custom questions, buffers, branding removal.
9. Rate limiting, account deletion, password reset, rewritten legal pages, and a new landing page.

That is about 200–230 engineering hours (§13).

**Realistic hours to launch:** about 280 realistic; 190 optimistic, 420 pessimistic, for the full proposed MVP. The minimum above is about 220.

Your commit history shows roughly 23k lines across 50 commits in about 6 weeks with AI assistance. If that pace holds, calendar time will be much shorter than these conventional estimates suggest.

**Can the coaching platform be kept while launching separately?**
Yes. Keep it in the same app and database, switched off by default with a per-workspace flag (`businesses.coaching_enabled`), and keep its tests running. It can come back later as a paid add-on. If it isn't revived within about 6–12 months, delete it in one planned migration.

A fork (Option C) would double your infrastructure and Google verification work for a product you wouldn't be actively developing.

**What I would do first, as the sole developer**
1. **This week:** test Google Meet creation on dev under the current scopes. Record the demo video and submit Google OAuth verification, because it's the longest pole.
2. **Next:** add the coaching flag and the 60-second onboarding (personal workspace, default event type, link screen). This is the product's core promise.
3. **Then:** the lifetime license checkout, plus rate limiting and the reliability fixes.

---

## 1. Executive summary

- **What's already there.** schedulefa.st (Next.js 16, Supabase with RLS, Drizzle, Stripe, Resend, Google and Zoom over plain `fetch`) is live at www.schedulefa.st. It already has:
  - event types (`booking_pages`) with notice, booking window, buffers and custom questions;
  - a DST-safe slot engine;
  - a database-level double-booking guard across all of a person's businesses;
  - public booking with guest reschedule and cancel;
  - Google Calendar (busy times in, events out), Zoom, paid calls via Stripe Connect, emails and reminders.
- **What's missing for a Calendly competitor:**
  - Google Meet
  - automatic onboarding with a default event type
  - username URLs
  - global time zones
  - date overrides
  - booking history and a detail page for each booking
  - lifetime licensing
  - abuse protection
  - password reset and account deletion
  - Google OAuth verification
  - general positioning on the site
- **Recommendation: Option A+.** Turn this app into the scheduling product, keep coaching as a dormant module behind one per-workspace flag, and don't fork, build a monorepo or build a plugin system.
- **Data model.** Keep "business" as the tenant, but present it as a personal workspace that's created automatically. Add a `licenses` table. Use only additive migrations.
- **Estimate.** About 280 realistic engineering hours to the full proposed MVP, about 220 to the minimum. Infrastructure costs stay small next to lifetime revenue at every scale modelled. The real long-term costs are support, per-booking email volume, and abuse, so fair-use limits and caching are required from day one.

## 2. Codebase architecture overview (verified)

**Layout**
- `app/` is the product: about 23k lines of TS/TSX in `src` and about 1.3k lines of DB tests.
- `landing/` (static waitlist page with stale pricing) and `platform/` (Vite prototype on localStorage) haven't been touched since the first commit and nothing imports them. They're dead and should be archived.
- `docs/` holds the plan, spec, roadmap and decision log.

**Stack**
- Next 16 App Router with React 19, server actions and `proxy.ts` (session refresh plus route protection).
- Supabase Auth: password with email confirmation, Google OAuth, magic links for existing users.
- Postgres with RLS. Helpers are in the `private` schema (`is_member`, `has_role`, `family_can`, …). Some tables are server-only (`bookings`, tokens, billing), and column grants hide secrets.
- Drizzle schema in `src/db/schema.ts`: 34 tables. 33 migrations, applied automatically on production deploys.

**Tenancy**
- `businesses` are the tenants, and `memberships` give roles (owner/admin/coach plus `coaches` and `financial` flags).
- A person's own data is keyed by `user_id` (D-057): `availability_schedules`, `availability_time_off`, `google_calendar_*`, `zoom_*`.
- The current business is chosen by the `sf_business` cookie.

**Scheduling path**
1. `/b/[business]/[page]` (`page.tsx` + `picker.tsx`) calls `availableStarts` in `lib/booking/server.ts`.
2. That uses `memberTime` (hours and busy times plus Google free/busy) and `bookableStarts` in `lib/slots.ts`.
3. Booking goes through `bookCall`. The insert is guarded by the `bookings_no_overlap` exclusion constraint (`0009`). After that, `afterConfirmed` creates the Zoom meeting and Google event and sends Resend emails.
4. Guests manage their booking at `/m/[token]` (HMAC token).

**Billing**
- `lib/billing/plans.ts` (Free/Solo/Team, `planLimits`) and `lib/billing/server.ts` (`workspacePlan`, `checkFeature`, `syncSeats`).
- Stripe subscription Checkout lives in `app/app/settings/subscription/actions.ts`.
- `api/stripe/webhook` hands events to `processStripeEvent`, which records each event once in `stripe_events`.
- Connect handles paid calls and package payments.

**Jobs:** pg_cron runs every 15 minutes and calls `/api/cron/reminders` through pg_net, with its URL and secret in Vault. That endpoint runs `processUnpaidReservations` (coaching) and `sendDueReminders`. There is no `vercel.json`.

**Tests**
- 20 unit test files (about 143 cases): slots and DST, booking rules, billing, payments, crypto, Google scopes, insights and more.
- One database test file (`tests/db/rls.test.ts`, about 50 cases) covering RLS and server functions.
- CI runs typecheck, unit tests, the DB tests on Postgres 15, and a build.

## 3–4. Feature inventory and reusability matrix

Classifications:
1. Reuse as-is.
2. Minor changes.
3. Substantial refactor.
4. Remove from the MVP but keep.
5. Missing.

Priority: **P0** blocks launch · **P1** soon after launch · **P2** later · **—** not in this product.

| Feature | Status today (verified) | Key files | Class | Changes needed | Hours | Depends on | Risk | Priority |
|---|---|---|---|---|---|---|---|---|
| Email/password and magic-link auth | Ready | `app/(auth)/actions.ts`, `auth/confirm/route.ts` | 1 | — | 0 | — | — | P0 |
| Google sign-in | Ready | `signInWithGoogle` | 1 | Make it the main button | 1 | — | — | P0 |
| Password reset | Missing | — | 5 | Request and update-password pages | 4 | Supabase email templates | Locked-out users become support tickets | P0 |
| Account deletion and data export | Missing; the legal pages say to email you | — | 5 | Self-serve delete: cancel future bookings, revoke Google/Zoom, delete the auth user; bookings CSV | 12 | Booking lifecycle | Google user-data policy and privacy law | P0 |
| Onboarding (create a business) | Works, but it's a coaching form with US time zones only, no default event type, and the slug can't be edited | `app/onboarding/*`, `create_business` RPC | 3 | One screen, workspace created automatically, default event type, link screen | 16 | Time zones, URLs | Low | P0 |
| Multiple businesses and switcher | Ready (D-057) | `business-switcher.tsx`, `switch-actions.ts` | 4 | Hide | 1 | Flag | — | — |
| Team: invitations and roles | Ready (D-060) | `app/app/team`, `lib/team` | 4 | Hide; future Team license | 1 | Flag | — | P2 |
| Event types (`booking_pages`) | Partial: create, edit and on/off work. No delete or duplicate, no daily limit, the window is capped at 60 days, one duration only | `app/app/booking-pages/*`, `booking_pages` | 2 | Duplicate, archive, daily limit, longer window, guest phone | 12 | — | Low | P0/P1 |
| Custom questions | Ready (up to 10; short, paragraph, single, multiple) | `lib/booking/questions.ts` | 1 | Gate to Pro | 1 | Licenses | — | P0 |
| Buffers, minimum notice, booking window | Ready (buffers are checked in app code, not by the DB) | `slots.ts`, `bookableStarts` | 1 | — | 0 | — | Concurrent bookings could break a buffer (rare) | P0 |
| Round-robin and shared pages | Ready (D-061) | `booking_page_hosts`, `fairestFirst` | 4 | Hide; Team license later | 0 | — | — | P2 |
| Weekly availability | Ready; defaults to weekdays 9–5 | `app/app/availability`, `availability_schedules` | 2 | Neutral copy | 1 | — | — | P0 |
| Time off and vacations | Ready (removes time only) | `availability_time_off` | 1 | — | 0 | — | — | P0 |
| Date-specific overrides (adding hours) | Missing | — | 5 | An `available` kind on time off, or a small table; `slots.ts` merge; UI | 14 | — | Medium (slot maths) | P1 |
| Multiple availability schedules | Missing | — | 5 | Defer | — | — | — | P2 |
| Business opening hours and per-business hours | Ready (D-059) | `membership_availability`, `hoursForBusiness` | 4 | Hide; keep the logic | 0 | — | — | — |
| Host time zones | Partial: 7 US zones | `validation.ts` `US_TIME_ZONES` (22 uses) | 2 | Accept any IANA zone, searchable picker, DST fuzz test | 6 | — | Low; DB `create_business` already validates zones | P0 |
| Slot engine and DST | Ready and well tested | `lib/slots.ts`, `slots.test.ts` | 1 | — | 0 | — | — | P0 |
| Double-booking guard | Ready: exclusion constraint on `host_user_id` across businesses; 23P01 handled | `0009_person_keys.sql`, `isOverlap` | 1 | — | 0 | — | — | P0 |
| Public booking page | Ready: calendar → times → details, guest time zone detected | `app/b/[business]/[page]/*` | 2 | `/<username>/<page>` alias; host photo (it currently shows the business logo); neutral copy | 11 | Slug edits | Low | P0 |
| Confirmation page | Ready, but anyone with the booking ID sees the manage link and the guest's email | `booked/[id]/page.tsx:54-64` | 2 | Require the token, or show only after the redirect | 2 | — | Privacy | P0 |
| Guest reschedule and cancel | Ready (HMAC link, refund rules) | `app/m/[token]`, `rescheduleBooking`, `cancelBooking` | 1 | Separate the link secret from the token key (keep a fallback) | 2 | — | Ops | P0 |
| Google Calendar connection | Code ready: PKCE, encrypted refresh token, several calendars for busy times, destination calendar, reconnect. Limited to testers | `lib/google/*`, `settings/integrations` | 2 | Remove the allowlist after verification | 1 | **Google verification** | **High (external)** | P0 |
| Busy-time conflict checks | Ready; fails safe (no slots) if the calendar can't be read | `busyTimes`, `memberTime` | 2 | 60–120 s cache; email the host when a reconnect is needed | 6 | — | Quota and cost | P0 |
| Google event create/update/delete | Ready (`sendUpdates=all`); failures recorded, no retries | `google/calendar.ts` | 2 | Retry in cron | 4 | Cron | Low | P1 |
| Google Meet | Missing | — | 5 | `conferenceData` on insert, a location enum value, store and show the link | 12 | Scopes, verification | Medium (scope) | P0 |
| Zoom | Works on the development app; marketplace review not done; booking doesn't check the host is connected | `lib/zoom/*`, `api/zoom/webhook` | 4 | Hide until Zoom approves; add a guard | 1 | Zoom review | Medium | P1 |
| Paid calls (Stripe Connect) | Ready in test mode (USD) | `lib/stripe/connect.ts`, `bookCall`, `stripe/events.ts` | 4 | Hide at launch; bring back as a Pro add-on | 0 | Stripe platform review | Refund support load | P1 |
| Booking emails | Ready (Resend, idempotency keys) | `lib/booking/emails.ts`, `lib/email/server.ts` | 2 | Neutral copy; split out the coaching templates | 4 | — | Low | P0 |
| Reminders (cron) | Works, but a failed send is lost (claimed first, never released), there's no try/catch per booking, and a bad time zone breaks the batch | `sendDueReminders`, `0016` | 2 | Try/catch per booking, release the claim on failure, validate time zones | 3 | — | Lost reminders | P0 |
| Hold expiry | Lazy (no sweep) | `bookCall`, `releaseHold` | 2 | Add a sweep to cron | 2 | — | False "taken" when rescheduling | P1 |
| Host bookings page | Partial: upcoming only, list and calendar, cancel without a confirmation step | `app/app/bookings/page.tsx` | 3 | Past and cancelled tabs, detail page, confirm with a reason, host reschedule, search | 20 | — | Low | P0 (tabs and detail) / P1 (rest) |
| Subscriptions (Solo/Team) | Ready in Stripe **test** mode only; no live keys, so no paying subscribers (inferred from the roadmap) | `lib/billing/*`, `settings/subscription` | 3 | Replace with lifetime Pro; keep complimentary | — | — | — | P0 |
| Lifetime license | Missing | — | 5 | `licenses` table, `mode:'payment'` Checkout, webhook branch, refund revokes | 24 | Stripe live | Medium (money) | P0 |
| Plan gating on the server | Ready (`checkFeature`, `planErrors`, reminder SQL) | `lib/billing/server.ts` | 2 | Re-point to Free/Pro | (in license) | — | — | P0 |
| Stripe webhook verification and idempotency | Ready (two secrets, `stripe_events`) | `api/stripe/webhook`, `processStripeEvent` | 1 | Add the license branch | (in license) | — | — | P0 |
| Branding | Partial: business logo and about. No colour, no "Powered by" control | `settings/business`, `business-logo.ts` | 2 | "Powered by" link on Free, removal on Pro, brand colour | 4 | Licenses | — | P0 |
| Rate limiting and anti-spam | Missing (only a honeypot and 3 upcoming bookings per email) | `schemas.ts`, `bookCall` | 5 | Postgres-backed limits per IP and per page; optional Turnstile | 10 | — | **Abuse and cost** | P0 |
| Security headers | Missing (only `poweredByHeader:false`) | `next.config.ts` | 5 | HSTS, frame-ancestors, nosniff, referrer policy | 4 | — | Clickjacking | P0 |
| Clients, guardians, files | Ready (D-070) | `app/app/clients`, `lib/clients/files.ts` | 4 | Behind the flag | — | Flag | — | — |
| Packages, credits, coaching sessions | Ready | `lib/clients/*`, `coaching-packages` | 4 | Behind the flag | — | Flag | — | — |
| Family portal (view, book, move, cancel) | Ready (D-073, committed e600fb8) | `app/family`, `lib/family` | 4 | Behind the flag | — | Flag | — | — |
| Intake and inquiries | Ready (D-074) | `lib/intake`, `b/[business]/inquire` | 4 | Behind the flag | — | Flag | — | — |
| Team dashboard, finances, coach pay | Ready (D-074) | `app/app/dashboard`, `lib/insights` | 4 | Behind the flag | — | Flag | — | — |
| Package card payments | Ready in test mode (D-076) | `lib/clients/card-payments.ts`, `app/pay` | 4 | Behind the flag | — | Flag | — | — |
| Landing page | Coaching positioning, subscription pricing | `components/landing/*`, `app/page.tsx` | 3 | Rewrite | 20 | Pricing | — | P0 |
| Legal pages | Coaching, minors and family wording | `app/(legal)` | 3 | Rewrite for a general product, plus a lawyer | 5 | — | Legal | P0 |
| Tests and CI | Ready | `tests/db/rls.test.ts`, `*.test.ts`, `.github/workflows/ci.yml` | 1 | Add license, onboarding and smoke tests | 10 | — | — | P0 |
| `landing/` and `platform/` folders | Dead | repo root | 4 | Delete; git keeps the history | 1 | — | — | P0 |

## 5. How much of the MVP is already built

**Method 1, counting requirements.** I took the 84 MVP requirements in your brief and scored each one: 1 for done, 0.5 for partial, 0 for missing.

| Area | Score |
|---|---|
| Auth and onboarding | 4.0 / 7 |
| Event types (including delete and daily max) | 13.0 / 19 |
| Availability | 5.5 / 8 |
| Public booking | 10.5 / 11 |
| Calendar integration | 6.5 / 8 |
| Booking management | 3 / 8 |
| Notifications | 6 / 7 |
| Monetization | 4.25 / 8 |
| Settings | 5 / 8 |
| **Total** | **57.75 / 84 = about 69%** |

**Method 2, weighting by effort.** About 280 hours of work remain (§13). Building the same MVP from scratch at this quality would take about 880 hours. My breakdown of that figure:

| Component | Hours |
|---|---|
| Auth, tenancy and RLS | 120 |
| Slot engine with DST tests | 80 |
| Booking flow | 100 |
| Google | 80 |
| Zoom | 40 |
| Stripe | 100 |
| Email and cron | 40 |
| Availability UI | 60 |
| Event type UI | 60 |
| Bookings | 40 |
| Settings | 40 |
| Landing and legal | 60 |
| Tests | 60 |

That gives (880 − 280) / 880 ≈ **68%**.

**Both methods land at about 70%.** The hard, risky parts are done (concurrency, DST, OAuth, payments idempotency). Most of what's left is product surface and launch work. The one exception is Google verification, an external wait.

## 6. Pivot strategy

| | A: Simplify in place | B: Second app in the same repo | C: Fork | D: Modular core and plugins |
|---|---|---|---|---|
| Time to MVP | **Fastest** | Slow: monorepo, two Vercel projects | Medium | Slowest |
| Complexity | Low | High | Medium | High |
| Maintainability | Good if coaching stays behind one flag | Shared-package churn | Every fix done twice | Plugin seams to maintain |
| Duplication | None | Some | Full | None |
| Database | One DB; coaching tables stay dormant | One DB shared by two apps | Two DBs | One DB plus module rules |
| Infrastructure cost | 1× | about 1.3× | about 2× | 1× |
| Google verification | Reuses the current app and domain | Shared | **A second verification and brand review** | Shared |
| Future flexibility | Good: coaching can return as an add-on | Good | Separate products | Best on paper |
| Tech debt | Coaching code carried while dormant | Package boundaries | Divergence | Abstractions with only one user |
| Breaking coaching | Low, with tests kept | Low | None | Medium |
| Commercial potential | High | High | High | Same as A, much later |

**Recommendation: A+.** Make this app the scheduling product:
- Add one per-workspace flag, `businesses.coaching_enabled`, defaulting to false.
- Set it to true for existing businesses, which are dev and QA data on prod (assumption: no real coaching customers, because Stripe is still in test mode).
- The flag hides the coaching nav, settings, routes and public intake. Coaching code paths stay in place and do nothing without coaching data.

Don't build a monorepo or a plugin system: one flag is the "module boundary" this codebase needs. Keep the domain: "schedule fast" fits a 60-second scheduler.

## 7. Proposed MVP feature list (challenged)

**Keep (P0)**
- Google sign-in and email sign-up; password reset.
- One onboarding screen; `schedulefa.st/<username>`.
- Default availability: weekdays 9–5 in the detected time zone.
- Default "30-minute meeting" event type with Google Meet.
- Event types:
  - create, edit, duplicate, archive
  - name, description, slug, duration
  - location: Meet, phone (with a guest phone question), in person, custom text or link
  - questions, notice, booking window, buffers
- Weekly hours, time off, any time zone; Google conflict checks across all calendars in one Google account.
- Responsive booking page showing the host's photo; guest time zone detection; no guest account.
- Confirmation page; reschedule and cancel links.
- Google create/update/delete; token refresh; disconnect and reconnect.
- Bookings: upcoming, past and cancelled tabs; a detail page; cancel with a reason.
- Emails:
  - host and guest confirmation, cancellation, reschedule
  - reminders on Pro
  - duplicate protection already exists; add retries for failures
- Stripe one-time checkout; Free and Pro entitlements; server-side gating; webhook verification; idempotency; refund revokes the license.
- Settings: profile, photo, URL, time zone, branding (logo, "Powered by" removal), calendar, license, delete account.

**Simplify or challenge**
- **"Multiple connected calendars":** sell it as "conflict checks across all your Google calendars", which works today. Connecting several Google accounts can come later.
- **Multiple schedules:** defer. Few solo users need them, and they add UI weight.
- **Date overrides:** these are a Pro promise. Either build them (14 h, P1, after launch week) or drop them from the launch Pro list. I'd drop them from launch copy and ship them in the first month.
- **Maximum daily bookings:** cheap (part of the 12 h event type work), but P1.
- **Zoom:** the code works, but Zoom requires marketplace approval before other accounts can install the app (assumption about Zoom policy). Hide it until approved.
- **Search:** a simple name/email filter on the bookings list only.
- **Custom branding:** logo plus "Powered by" removal at launch; brand colour is optional.

**Pricing challenge**
- TidyCal sells a cheaper lifetime deal (around $29 at my last knowledge; check current pricing), so $49 has to win on UX and Meet/Google polish.
- Your Free plan, with unlimited bookings, Meet and confirmation emails, is generous. Keep reminders Pro-only (emails cost money), keep "Powered by" on Free pages (your growth loop), and add soft fair-use caps (§11).

## 8. Application structure and onboarding

**Navigation:** Event types · Bookings · Availability · Integrations · Settings.

| Today | Becomes |
|---|---|
| `/app` "Today" | Home is **Event types**, with "Your link" and copy/share at the top |
| `/app/booking-pages` | Renamed **Event types** (same code) |
| `/app/bookings` | Kept; add tabs and a detail page |
| `/app/availability` | Kept; neutral copy; the Google connect card moves to Integrations |
| `settings/integrations` | Promoted to the top-level **Integrations** item |
| Settings | **Profile** (`settings/page.tsx`), **Booking page** (slug, photo, branding; built from parts of `settings/business`), **License** (replaces `settings/subscription`), **Account** (delete, export) |

**Hidden behind the coaching flag:**
- nav items: Clients, Coaching packages, Dashboard/Inquiries
- Team, and the business switcher (Team comes back with a Team license)
- settings: Intake, Coach pay, "Coaching reservations", opening hours
- routes: `/family`, `/pay`, `/b/*/inquire`, `/app/bookings/coaching`
- the family cards in onboarding and sign-up, and the `/family` redirect in `lib/workspace.ts`

**Copy:** reword everything coaching-specific to neutral language ("guests", "you"). This covers onboarding, Today, booking pages, availability, bookings, the public page ("one of X's coaches"), emails and the legal pages.

**Onboarding (about 3 clicks)**
1. Click "Continue with Google", or sign up with email.
2. One screen: "Your link: schedulefa.st/[paul-khayet]" (filled from your name, with a live availability check), plus "Time zone: America/Los_Angeles (detected)" and "Hours: Mon–Fri 9–5 (edit later)". Click **Create my link**. The server then:
   - creates the personal workspace (`create_business`);
   - creates a "30-minute meeting" event type;
   - skips saving availability, since the default hours already apply (D-062).
3. "Your link is live", with Copy, plus "Connect Google Calendar to block busy times and add Meet links" (Skip is allowed).
   - Until Google is connected, the default location falls back to "We'll send the meeting details".
   - Keep Google sign-in and calendar OAuth separate. Asking for calendar scopes at sign-in would make the first screen scarier, and it would push token handling through Supabase.

**URLs**
- Add top-level `/[slug]` and `/[slug]/[page]` routes that reuse the `/b/...` components.
- Keep a reserved-word list: app, b, m, pay, family, sign-in, api, privacy, terms, contact, onboarding and so on.
- Keep `/b/...` working.
- Make the slug editable. Old links break unless you keep a redirect row; that's P2.

## 9. Database and migration strategy

- **Is scheduling unnecessarily tied to businesses?** Structurally yes, but it's the right tenant for future teams. Keep it, and hide it with a personal workspace created automatically.
  - Moving event types to user ownership would duplicate every authorization path and RLS policy. That's not worth it.
  - Personal data is already keyed by `user_id`: hours, time off, Google, Zoom.
- **Do bookings need client records?** No. All coaching columns on `bookings` are nullable, and public bookings never set them (verified: `bookingView` returns null for coaching rows, and `/m` excludes them).
- **Does general scheduling need guardians?** No, except for `familyAccess` imports used for email CCs, which do nothing without data.
- **Does authorization support independent users?** Yes, as owners of a one-person workspace (`create_business` makes the owner a host with `coaches=true`).
- **Teams later?** Already supported (memberships, invitations, round-robin) and simply hidden.
- **Subscriptions → licenses:** add a new table. Don't bend `workspace_subscriptions`, whose CHECKs require `sub_…` ids.
- **Migrations:** only new, additive migrations. Never edit applied ones (auto-migrate on deploy; journal). Drop coaching only in a later, explicit cleanup.

**New and changed schema (minimal)**
- `licenses`:

  | Column | Type / notes |
  |---|---|
  | `id` | |
  | `business_id` | FK |
  | `purchaser_user_id` | |
  | `product` | `pro` (later `team`, `coaching`) |
  | `seats` | int, default 1 |
  | `livemode` | |
  | `stripe_checkout_session_id` | unique |
  | `stripe_payment_intent_id` | unique |
  | `amount_cents` | |
  | `status` | `active` or `refunded` |
  | `created_at`, `refunded_at` | |

  It is server-only (REVOKE from authenticated, like `workspace_subscriptions`). `workspacePlan(businessId)` becomes complimentary, then active license, then free. The reminder SQL in `sendDueReminders` is updated to match.
- `businesses.coaching_enabled boolean not null default false`. The migration sets it true for existing businesses.
- `location_type` enum: add `google_meet`. `bookings` already has `location_detail`; add `conference_id` (text) if you want to update or delete Meet details.
- `booking_pages`: `max_per_day int null` and `archived_at timestamptz null` (P1).
- `availability_time_off`: add `kind` (`busy` | `available`) for date overrides (P1). Alternatively a new `availability_overrides` table; the column is simpler.
- Optional: `rate_limits(key text, window_start, count)` for limits backed by Postgres.

**Table mapping**

| Decision | Tables |
|---|---|
| **Keep** | `businesses` (as "workspace"), `profiles`, `memberships`, `availability_schedules`, `availability_time_off`, `booking_pages`, `bookings`, `google_calendar_connections`, `google_calendar_tokens`, `stripe_events`, `contact_requests`, `workspace_billing_customers` (reuse the Stripe customer id for license purchases) |
| **Modify** | `businesses` (+flag), `booking_pages` (+limit, archive), `availability_time_off` (+kind), the `location_type` enum (+google_meet) |
| **Add** | `licenses`, optionally `rate_limits` |
| **Keep, dormant (hidden)** | `invitations`, `booking_page_hosts`, `membership_availability`, `zoom_*`, `stripe_accounts` |
| **Deprecate** | `workspace_subscriptions`: stop new subscriptions; keep `complimentary` rows as manual grants |
| **Not in the new product (keep the data)** | `coaching_packages`, `coaching_clients`, `client_guardians`, `client_files`, `family_access`, `client_packages`, `client_credit_periods`, `client_payment_requests`, `client_credit_payments`, `client_credit_events`, `coaching_reservation_locations`, `coach_pay_rates`, `intake_settings`, `inquiries`, `inquiry_events`; the `client-files` bucket; the coaching columns and constraints on `bookings` |

## 10. Security and reliability findings

| Area | Finding (verified unless marked) | Launch blocker? |
|---|---|---|
| Double booking and concurrent requests | The exclusion constraint on `host_user_id`/`tstzrange` covers all businesses, and 23P01 is handled. Overlaps between bookings of different durations are covered too, since the constraint compares time ranges. | No (solid) |
| Buffers under concurrency | Checked only in app code. Two simultaneous bookings could break a buffer. | No (P2: put buffers into the constraint's range) |
| Time zones and DST | `zonedTime` uses only `Intl` and is tested. Hosts are limited to US zones. **The guest's time zone isn't validated on the server** (`schemas.ts:39`, `max(64)` only). A bad value makes `whenText` throw: after the booking is saved no emails go out, and in reminders the rest of the batch is lost. | **Yes** (1 h fix: check with `Intl.supportedValuesOf`) |
| Expired OAuth tokens | Google `invalid_grant` or a 401 sets `needs_reconnect`, and the host then has no slots (fails safe). The host is only told in the app. | P1: email the host |
| External calendar conflicts and recurring events | Uses Google free/busy, which expands recurring events on Google's side. Fine. | No |
| Failed calendar event or meeting link | Recorded (`calendar_sync_error`, `meeting_error`); no retries; the booking still stands. | P1: retry in cron, alert the host |
| Duplicate Stripe webhooks | `stripe_events` gives once-only processing inside the transaction. | No |
| Duplicate emails | Resend idempotency keys. | No |
| Lost reminders | `sendDueReminders` claims, then sends, and never releases the claim; no try/catch per booking. | **Yes** for Pro (3 h) |
| Background jobs | One pg_cron job, configured through Vault. If the Vault secrets are missing it silently does nothing. | P1: heartbeat and alert |
| Cross-tenant access | RLS covers every table, with DB tests. But `adminDb` bypasses RLS in 32 files, so public paths depend on app-level checks. | No; keep adding DB tests for each new server function |
| OAuth token storage | AES-256-GCM, server-only tables. The key is also used for manage-link HMACs, and there's no rotation. | P1: separate the secrets; document the variable in `.env.example` |
| Public endpoint abuse, rate limiting, spam bookings | Only a honeypot and 3 upcoming per email. No IP limits, no captcha, no email verification. Each page view makes free/busy calls. Anyone can make your domain email any address. | **Yes** |
| Confirmation page leak | `booked/[id]` shows the manage link and guest email to anyone holding the UUID (unguessable, but leaks through history and referrers). | **Yes** (2 h) |
| Account deletion and privacy | No self-serve deletion or export; legal pages reference minors. | **Yes** |
| Password reset | Missing. | **Yes** |
| Security headers | None. | **Yes** (4 h) |
| Coaching, child or guardian data exposed through general APIs | Public routes never read client tables; `bookingView` and `/m` exclude coaching rows; RLS tests cover guardians. Low risk, and lower still with coaching off. | No |

**Minimum testing for a public release**
1. Keep the unit and DB suites green in CI.
2. New DB tests:
   - license grant is idempotent; a refund revokes it;
   - onboarding creates the workspace, the default event type and a unique username;
   - rate-limit counters;
   - a workspace with coaching off has no coaching surfaces.
3. A slot-engine fuzz test across all IANA zones around DST transitions, now that hosts can pick any zone.
4. One end-to-end smoke test of the golden path: sign up → link → guest books → emails → guest reschedules → cancels. Use Playwright against a preview deploy, or a written checklist if you don't want the dependency.
5. Manual runs:
   - Stripe test-mode buy and refund;
   - Google connect, Meet creation, disconnect and reconnect;
   - one test across a DST change.

## 11. Infrastructure costs (assumptions stated; check current vendor prices)

**Assumptions**
- An "active user" is a host who signs in or receives a booking that month; 85% Free, 15% Pro.
- Bookings per active host per month: light 4 · moderate 15 · heavy 50.
- About 6 booking-page views per booking. Each view is one server render plus 1–2 Google free/busy calls (the Google API is free, but quota-limited).
- Emails per booking: about 2.3 on Free, about 3.3 on Pro (adds a reminder); about 2.45 blended.
- Prices are from memory and must be checked:

  | Service | Assumed price |
  |---|---|
  | Vercel | Pro $20/month plus usage (invocations, active CPU, bandwidth beyond the included amount) |
  | Supabase | Pro $25/org with Micro compute included. Compute sizes: Small $15, Medium $60, Large $110, XL $210, 2XL $410. Disk beyond 8 GB is about $0.125/GB. Auth includes 100k MAU, and only hosts sign in |
  | Resend | Free up to 3k emails; $20 for 50k; $90 for 100k |
  | Amazon SES | about $0.10 per 1k emails at volume |
  | Stripe | 2.9% + 30¢ per sale, so about $1.72 on $49 |
  | Sentry | free, or $26/month |
  | Domain and support inbox | about $10–15/month |

**Emails per month**

| Active users | Light | Moderate | Heavy |
|---|---|---|---|
| 100 | 1k | 3.7k | 12k |
| 1k | 10k | 37k | 123k |
| 5k | 49k | 184k | 613k |
| 10k | 98k | 368k | 1.2M |
| 50k | 490k | 1.8M | 6.1M |
| 100k | 980k | 3.7M | 12M |

**Estimated total monthly cost (light – heavy)**

| Active users | Hosting (Vercel) | Database (Supabase, prod + dev) | Email | Other | **Total / month** |
|---|---|---|---|---|---|
| 100 | $20 | $35 | $0–20 | $10 | **$65–85** |
| 1,000 | $20 | $35 | $20–90 | $10 | **$85–155** |
| 5,000 | $20–60 | $50–75 | $20–60 (SES from about 100k/month) | $20 | **$110–215** |
| 10,000 | $30–100 | $60–110 | $10–120 | $30 | **$130–360** |
| 50,000 | $100–500 | $110–220 | $50–610 | $50 | **$310–1,380** |
| 100,000 | $200–1,200 | $220–430 | $100–1,200 | $80 | **$600–2,900** |

**What this means.** At 100k active users with moderate use, infrastructure is about $0.011 per active user per month. Each Pro customer carries about 5.7 free users, so a Pro customer costs about $0.07/month, and $47 net covers decades of infrastructure. Infrastructure is not the threat. The threats are:
1. **Support time:** lifetime customers expect support forever.
2. **Email volume growing with bookings** (move to SES above about 100k/month).
3. **Abuse:** free/busy and email amplification on public pages.
4. **Heavy outliers**, such as agencies doing thousands of bookings.
5. **Revenue depends on new sales forever**, so marketing, not infrastructure, sets survival.

**Cost reductions**
- Cache free/busy per host for 60–120 seconds, and fetch only the visible month rather than 60 days.
- Rate limits per IP and per page.
- Move email to SES at volume (the code is plain `fetch`, so the switch is small).
- Pause calendar fetching for accounts idle more than 6 months.
- Keep the 15-minute cron (about 2.9k calls a month, negligible).
- Photos are already compressed to under 750 KB.
- Don't add per-user paid vendors (SMS, AI, custom-domain SSL providers) to the lifetime tier.

**Fair use (in the terms; enforce softly)**

| | Free | Pro |
|---|---|---|
| Event types | 1 | Unlimited |
| Bookings per month | Up to about 200 | Up to about 1,000 per account |
| Reminder emails per booking | None | 2 |
| Questions per page | — | 10 (already enforced) |

**Bought separately (prepaid credits or add-ons, not lifetime)**
- SMS reminders (Twilio plus 10DLC fees)
- AI features
- Team seats (one-time per seat)
- Custom domains
- Paid appointments: an optional platform fee via a Connect `application_fee` (this changes D-042)
- High-volume email packs

## 12–13. Implementation roadmap and hours (solo developer, part-time)

Each milestone gives hours as optimistic / realistic / pessimistic.

### M1: Product separation and simplification (20 / 30 / 45 h)

**Tasks**
1. Migration for `businesses.coaching_enabled` (true for existing businesses); a `coachingEnabled` value from `requireWorkspace`.
2. Gate the nav (`app/app/nav.tsx`, `layout.tsx`), settings nav (`settings/nav.tsx`), coaching routes (layouts for clients, coaching-packages, dashboard, bookings/coaching, family, pay, inquire), the onboarding and sign-up family cards, and the `/family` redirect in `lib/workspace.ts`.
3. Hide Team, the switcher, round-robin, paid calls and Zoom for the MVP.
4. Neutral copy: onboarding, Today, booking pages, availability, bookings, public page, emails.
5. Delete `landing/` and `platform/`; update the README and docs (record the decision as D-077 in `PRODUCT_PLAN.md`).

**Done when:** a new account sees no coaching words or screens; existing coaching businesses work unchanged; all tests pass.

**Risks:** missing a coaching surface. Grep for coach, famil, client and package.

### M2: Core scheduling (85 / 120 / 170 h)

Recommended order:
1. **Time zones** (6 h): accept any IANA zone (replace `US_TIME_ZONES` checks), searchable picker, guest time zone validated on the server, DST fuzz test.
2. **Onboarding** (16 h): one screen, `create_business` plus the default event type, link screen, optional Google step. Files: `app/onboarding/*`, `booking-pages/actions.ts` (reuse the create logic).
3. **URLs** (8 h): `app/[slug]/page.tsx`, `app/[slug]/[page]/page.tsx` reusing the `/b` components, reserved words, an editable slug action.
4. **Google Meet** (12 h): first test `conferenceData.createRequest` under `calendar.events.owned` on dev. Then enum migration, `lib/google/calendar.ts` insert with `conferenceDataVersion=1`, save the link to `location_detail`, show it in emails and on `/m`.
5. **Reliability** (16 h):
   - try/catch per reminder and release the claim on failure
   - hold-expiry sweep in cron
   - Calendar, Zoom and email side effects through `after()`, with a status column and a cron retry
   - Zoom-connected guard in `bookCall`
   - fix the `booked/[id]` leak
6. **Abuse and cost** (10 h): Postgres-backed limits on `bookAction` and slot loading; free/busy cache (a `unstable_cache`/Postgres TTL keyed by host and month); optional Cloudflare Turnstile.
7. **Bookings** (20 h): past and cancelled tabs, `/app/bookings/[id]` detail for general bookings, confirm-and-reason on cancel, host reschedule (send the guest the manage link, or pick a time with the existing `rescheduleBooking`), name/email filter.
8. **Event types** (12 h): duplicate, archive, `max_per_day`, longer booking window (chunk free/busy), guest phone for phone calls.
9. **Host photo** on the public page (3 h): make profile photos public-read or serve signed URLs.
10. **Date overrides** (14 h, can move to P1): the `kind` column, a merge step in `hoursForBusiness`, calendar UI.
11. **Mobile polish** (3 h).

**Done when:** a new user goes from Google sign-in to a working link in under 60 seconds; a guest on a phone books, gets a Meet link and email, reschedules and cancels; the host sees all three tabs.

**Risks:** the Meet scope; free/busy caching serving stale times (keep the time-to-live short and recheck at submit, which `bookCall` already does).

### M3: Monetization (25 / 36 / 55 h)

**Tasks**
1. `licenses` migration with RLS revoked; `workspacePlan` reads it; `plans.ts` becomes Free/Pro (`planLimits`); remove the Solo/Team purchase UI.
2. `startCheckout` switches to `mode:'payment'` with `metadata.kind='license'`. `processStripeEvent` gets branches: `checkout.session.completed` grants the license; `charge.refunded` revokes it (existing workspaces keep what they already created; limits only stop creating more, following the D-072 pattern). Promo codes are allowed.
3. Settings → License page, pricing page, upgrade prompts, receipt email.
4. "Powered by schedulefa.st" on Free pages (with a referral parameter); removal and brand colour on Pro.
5. DB tests.

**Files:** `lib/billing/*`, `settings/subscription/*`, `lib/stripe/events.ts`, `api/stripe/webhook`.

**Done when:** a test-mode purchase grants Pro once, even with a replayed webhook; a refund revokes it; gates hold on the server.

**Risks:** the money path. Reuse the `stripe_events` pattern.

### M4: Production readiness (35 / 55 / 90 h, plus external waits)

**Tasks**
1. Google verification: demo video, submission, replies. About 6 h of work plus 2–6 weeks of waiting; start during M1.
2. Stripe live mode for platform payments, and a live webhook endpoint (3 h).
3. Password reset (4 h).
4. Account deletion and export (12 h).
5. Security headers (4 h).
6. Sentry free tier, plus alerts for sync errors and cron heartbeats (5 h).
7. Legal rewrite plus a lawyer (5 h).
8. Golden-path smoke test in CI (10 h).
9. `.env.example` gaps and a separate manage-link secret with a fallback (3 h).
10. Basic load and abuse test of the booking endpoint (3 h).

**Done when:** every launch blocker in §14 is closed and Google has approved the app.

### M5: Public launch (25 / 40 / 60 h)

**Tasks**
1. New landing page, pricing, comparison pages ("Calendly alternative with lifetime pricing", "vs TidyCal") and FAQ (20 h).
2. SEO: metadata, OG images, sitemap, robots (4 h).
3. Privacy-friendly analytics and activation events: signup → link → first booking (4 h).
4. Website embed: an iframe snippet, with `frame-ancestors` allowed on booking routes only (6 h).
5. Help page and support inbox; a demo video (6 h).

**Total effort**

| Scope | Optimistic | Realistic | Pessimistic |
|---|---|---|---|
| Full proposed MVP (M1–M5) | **190 h** | **281 h** | **420 h** |
| Minimum viable launch (§0; drops date overrides, host photo, embed, half of the booking-management and event-type extras, the Playwright test) | 160 h | 220 h | 300 h |

## 14. Launch-blocking issues

1. Google OAuth verification is not done, and Meet is not built. Decide the scopes before submitting.
2. No lifetime license, Pro entitlements or refund handling.
3. No rate limiting or captcha on public booking, and no free/busy caching.
4. The guest time zone isn't validated (it breaks emails and the reminder batch).
5. A failed reminder is lost; there's no isolation per booking.
6. The `booked/[id]` page exposes the manage link and guest email by bare ID.
7. No password reset and no account deletion or export.
8. No security headers.
9. Hosts can only choose US time zones.
10. Onboarding forces a "coaching business"; there's no default event type and no short link.
11. Coaching copy and screens show up for general users; the legal pages are about minors and families.
12. Stripe isn't in live mode for platform payments.

## 15. Deferred until after launch

**Built already (keep hidden, easy to bring back)**
- Teams, invitations and round-robin: a future Team license.
- Paid appointments through Stripe Connect.
- Zoom, once Zoom approves the app.
- Multiple businesses.
- The whole coaching suite: clients, packages, credits, family portal, intake, dashboard, coach pay.

**Not built (don't build before launch)**
- Multiple schedules
- Several Google accounts, Outlook or iCloud
- SMS
- Workflows and automation
- CRM integrations
- Custom domains
- Analytics beyond the basics
- AI features
- Native apps
- Group events
- Routing forms
- Calendly import (a good early post-launch addition)

**Worth keeping because they cost little to carry**
- Round-robin and Teams: already built, and the basis for a Team license.
- Paid calls: Calendly charges for this.
- Custom questions and buffers: Pro value.
- The multi-business switcher: agencies.

## 16. Shortest technical path to the first 100 paying customers

1. **The 60-second activation path**: Google sign-in, link created, Meet, calendar connected. Measure signup → link → first booking.
2. **A viral loop** on every Free booking page: "Powered by schedulefa.st" with a referral parameter, plus guest confirmation emails that invite guests to sign up.
3. **A lifetime-deal funnel**: Stripe Checkout with promo codes for launch communities (Product Hunt, Indie Hackers, Reddit niches). If you go through AppSumo-style marketplaces, add `license_codes` redemption (about 6 h).
4. **Comparison and SEO pages** that target "Calendly alternative", "lifetime scheduling app" and "TidyCal alternative".
5. **The website embed**, so it can replace Calendly on existing sites.
6. **Calendly import** in month 1: event types through Calendly's API with a personal token. It lowers switching friction.
7. **Existing warm leads**: the coaching contacts from your validation interviews are natural first users. A complimentary Pro grant already works through `workspace_subscriptions.source='complimentary'`.

---

## What's verified and what isn't

**Verified by reading code:** everything in the tables above that cites a file, function or migration. I personally spot-checked:
- the `booked/[id]` leak (`page.tsx:54-64`);
- guest time-zone validation (`schemas.ts:39`);
- the reminder claim (`server.ts:837-850`);
- `MAX_LOOKAHEAD_DAYS = 60`;
- the public page showing the business logo rather than the host's photo;
- the plan limits in `plans.ts`.

**Not verified:**
- production data (whether real coaching customers or subscribers exist; inferred "no" from test-mode Stripe);
- Vercel project settings and Vault secrets on prod;
- ~~whether `calendar.events.owned` allows Meet creation~~ Tested on dev 2026-12-24: it does, and the link stays the same when the event is moved;
- Google free/busy's maximum time range;
- Zoom's distribution rules;
- every vendor price, and competitor prices (TidyCal);
- behaviour on mobile devices beyond the earlier QA in this project.

## Status

Audit written 2026-12-07. No application code, schema or deployment has changed. Milestone 1 starts only when it's explicitly approved; record that decision in the decision log in `PRODUCT_PLAN.md` as D-077.
