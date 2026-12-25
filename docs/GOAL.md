# Goal: what people expect when they switch from Calendly

Work through the list in order. It runs from most to least useful, so stopping partway is fine.
Background: `docs/PRODUCT_PLAN.md` (decisions D-077 to D-098), `app/README.md`. The last list is `docs/goals/2026-12-scheduler-features.md`.

## List

Mark each one `[x]` done, or `[blocked]` with the reason, and add a line on how it was checked.

- [x] 1. **Old links keep working.** When someone changes their own link or an event type's link, the old address forwards to the new one, in shared links and in website embeds. Nobody else can take an old link while it still forwards, so guests never land on a stranger's page.
  - Done (D-099). Checked with database tests (renaming either link, both, changing back, someone else asking for an old link even at the same moment, booking from a page that was already open) and on dev by renaming both links in the app: the ordinary, `/b/` and `/embed/` addresses all forward and keep whatever followed the `?`.
- [x] 2. **Several lengths for one event type** (Pro and Team). The host decides, for each event type: one length, as now and by default, or a choice they set, such as 15, 30 and 60 minutes. Guests only pick from the host's list and can't type their own. They choose the length first, then see only times with room for it. On paid event types each length has its own price. Emails, calendar entries, the CSV and link previews show the length that was booked.
  - Done (D-100). Checked with unit tests (which lengths and prices are allowed, how they’re worded) and database tests (times with room for each length, booking, moving, price at checkout, lengths that aren’t offered), and on dev: locked on Free, set up on Pro with a mistake along the way, then a 60-minute booking on an embedded page at phone width.
- [x] 3. **Guests can bring others.** When booking, a guest can add a few email addresses. Those people get the invitation, and hear about changes and cancellations, but can't change the booking. The host sees who's coming. It can't be used to send email to strangers in bulk.
  - Done (D-101). Checked with unit tests (reading addresses, what the emails say and leave out) and database tests (invitation, new time and cancellation, no way to change the booking, the limits), and on dev at phone and desktop width: a mistyped address, then a booking with two others, and how the guest and the host see it.
- [x] 4. **Group events.** Several guests can book the same time, up to a limit the host sets, for classes and webinars. The page shows how many places are left. Each guest can cancel their own place, and never sees who else is coming. The host can cancel the whole session. The last place can't be taken twice.
  - D-102
- [x] 5. **Different hours for different event types.** An event type uses the host's usual hours, or hours of its own, such as sales calls only in the mornings. Time off, hours for one date and busy calendars still apply.
  - D-103
- [x] 6. **Reminders the host controls** (Pro and Team). For each event type: when reminders go out, up to three, and a few words of the host's own. The day-before reminder stays the default. None is sent twice, or for a time that's already passed when they book.
  - D-104
- [x] 7. **Approve bookings first.** An event type can ask the host to say yes. A request holds the time, the guest is told it isn't confirmed yet, and the host accepts or declines from the app or the email. Requests nobody answers run out before the meeting, and the guest is told. On paid event types nobody is charged for a request that's declined or runs out.
  - Done, D-105. “Accept each booking yourself” on an event type turns bookings into requests. Accept or decline in the app, or from a button in the email that works without signing in. The real Stripe page wasn’t opened for this one: the only connected test account on dev is Coach Paul’s, so payment after accepting is covered by tests with Stripe faked. Worth one try with a test card.
- [x] 8. **Book for a guest.** The host adds a booking themselves, for example after a phone call, by picking a free time and entering the guest's name and email. The guest gets the usual confirmation and can move or cancel it. The host isn't asked to pay.
  - Done, D-106. “Book for a guest” on the Bookings page: pick the event type, a free time, and the guest’s name and email.
- [x] 9. **Pre-filled links.** `?name=` and `?email=` on a booking link or embed fill in the guest's details, which they can still change. Nothing is booked or sent until they press the button.
  - Done, D-107. Works on event type links, embeds, the main booking link (which passes the details on) and old links that forward. Each event type’s page shows an example.
- [x] 10. **The host's own color** (Pro and Team) on booking pages, embeds and guest emails. Text on it stays readable whatever color they pick, in light and dark.
  - Done, D-108. In Settings → Booking page (Business, for a business). Used on the booking pages, embeds, the pages guests get by email, and emails to guests.
- [x] 11. **Small fixes.** Email a host when an owner or administrator cancels their booking. Try failed Zoom changes again, the way Google Calendar ones are (D-092). Add `/favicon.ico`.
  - Done, D-109. All three. Zoom itself was faked in the tests, because no test account on dev has Zoom connected.

## Rules

- **Branch:** work on `goal/switching-from-calendly`, made from `main`. This file and the move of the old list aren't committed yet, so include them in the first commit. One commit per finished item. Never push, merge to `main`, deploy or open a pull request.
- **Databases:** only the dev Supabase project (`agfwvmihdjmwftbvlefh`). Never production, never another project. New migrations are allowed on dev if they only add things. Replacing a rule with one that allows more, such as a new booking status, is fine too. Never edit a migration that's already applied, and never drop or rewrite data.
- **Double bookings:** `bookings_no_overlap` must keep protecting every ordinary booking as strictly as it does now. Group events and requests have to work with it, not around it.
- **Existing accounts:** nothing changes for an event type until its host turns something on.
- **Secrets:** never print, move or commit keys. Leave `.mcp.json` out of commits.
- **Money and messages:** Stripe test mode only, with Stripe's test cards. No email to real people. Use example.com addresses.
- **Test accounts:** throwaway accounts on dev are fine. Delete them afterwards, along with test bookings, and leave Paul's own data as it was, including Coach Paul, Test Tutoring Agency, `test@example.com` and `qa.coach@example.com`.
- **Coaching stays hidden.** No coaching words or screens where people can see them, and don't break the coaching code or its tests.
- **Embeds:** anything new on a booking page also has to work in `/embed/…` (D-096), where our cookies and other pages don't.
- **Scope:** only what's on the list. No Outlook calendar and no text messages. No new paid services, and no new packages unless an item can't be done without one. Write other ideas under "Noticed" below.
- **Decisions:** don't stop to ask. Pick the simplest sensible option and write it under "Decisions for Paul". If an item truly needs him, mark it blocked and go on to the next.
- **Copy:** plain, short, and only what works today. Limits are in `app/src/lib/billing/plans.ts`. New features are on every plan unless the list says Pro and Team. For those, update the plan table, the landing page's pricing and the message people on Free see.
- **Cost:** work directly, without subagents. Read only what an item needs.

## Before each commit

From `app/`, side by side to save time: `npm run typecheck`, `npx vitest run --project unit`, `npx vitest run --project db` and, with the dev server stopped, `npm run build`. New behaviour gets tests. Anything people can see is also tried in the browser on localhost:3100, at desktop and phone width.

The database tests need a throwaway Postgres in `TEST_DATABASE_URL`, never Supabase. To make one with Homebrew's Postgres 14 (`/opt/homebrew/opt/postgresql@14/bin`), in a temporary folder:

```bash
initdb -D pgdata -U postgres && pg_ctl -D pgdata -o "-p 55432" -l pg.log start && createdb -h localhost -p 55432 -U postgres sf_test
```

Then use `TEST_DATABASE_URL=postgres://postgres@localhost:55432/sf_test`, and stop it at the end.

## Decisions for Paul

- **2. Several lengths are part of Pro and Team.** Free includes one active event type, and three lengths in one would give away most of what more event types are for. (Decided when the list was written.)
- **1. An account’s last 10 old links forward.** Older ones are let go, and someone else could then take them. An event type’s old links forward for as long as it exists.
- **2. The shortest length is already chosen when a guest arrives.** They see times straight away and can change it above the calendar. Every email about such a booking says which length it was, and the bookings download has a new “Minutes” column.
- **3. Guests can only bring others once the host ticks “Let guests bring others”.** It’s off for every event type, new ones included, because extra people in a one-to-one meeting should be the host’s choice. The people they bring don’t get the day-before reminder; only the guest who booked does.
- Group events: a guest can cancel their place but not move it to another session (they cancel and book again), and a host can cancel a session but not move it. Moving is worth adding if hosts ask.
- Group events have one length, no "bring others", and at most 50 places. The same person can book more than one place (up to the usual three upcoming bookings), so a parent can book two children with one email address.
- With Google Meet, group guests aren't on the Google event (it would show them each other), so they ask to join and the host lets them in. The form says so.
- Hours for one event type: on a date with its own hours, the event type is open only where the two overlap. The other choice was letting the date win, but that would offer a mornings-only call in the afternoon.
- Reminders are chosen from a list (30 minutes, 1, 2, 4 or 12 hours, 1, 2 or 3 days, a week) instead of typing any number. The schedule runs every 15 minutes, so nothing shorter than 30 minutes is offered.
- The host’s words are one note per event type, added to every reminder for it, up to 500 characters.
- Requests wait up to 3 days, or until an hour before the meeting. If the meeting is less than 2 hours away, the host has half the time that’s left.
- On paid event types the guest pays after the host accepts, and has a day to do it. The other choice was taking card details with the request and charging later, which is more to go wrong and scarier for guests.
- When several people host together, one of them accepting or declining answers for all of them. Owners and administrators can answer too.
- A guest can cancel a booking the host accepted, but can’t move it, because the host agreed to that one time. The host can still move it.
- Accepting bookings first doesn’t work with group events. The form hides it for them.
- Anyone who has the host’s email can answer the request from its link, without signing in. The email says not to forward it.
- A booking the host adds is free, even on a paid event type. The page says so, and to collect the money themselves.
- The host isn’t asked the event type’s questions for guests, because they often won’t know the answers. A phone call still needs the guest’s number.
- On event types where the host accepts each booking, a guest the host booked can cancel but not move it, the same as any other booking there.
- A host who books a guest themselves only gets the “New booking” email if they need it to put the booking on their calendar, so not when Google Calendar is connected.
- Only the name and email can be filled in, as the list says. Answers to an event type’s own questions can’t.
- One color for the whole account, not one for each event type.
- Very pale colors on a light page, and very dark ones on a dark page, are moved slightly on buttons, or guests couldn’t see the button.
- Someone who never connected Zoom is told to send their own link, and we don’t keep trying.

## Noticed

- Event types that only the removed person hosted are turned off, not handed over. The owner can turn them back on by picking another host. (From the last list.)
- Before D-104, moving a booking to a time less than a day away sent a “day before” reminder minutes after the “new time” email. That’s fixed as part of it.
- An accepted request the guest takes back before paying shows as “Cancelled by the guest”, not “Request taken back”.
- If Zoom makes a meeting but its answer never reaches us, trying again makes a second one. The guest only gets one link, but the host may see an unused meeting in Zoom. Google has a way to avoid this, and Zoom doesn’t.
- A coach isn’t emailed when an owner cancels their coaching session. Coaching is hidden, so that’s unchanged.
