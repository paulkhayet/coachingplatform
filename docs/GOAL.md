# Goal: finish the scheduler features

Work through the list in order. It runs from most to least useful, so stopping partway is fine.
Background: `docs/PIVOT_AUDIT.md` (Progress), `docs/PRODUCT_PLAN.md` (decisions D-077 to D-086), `app/README.md`.

## List

Mark each one `[x]` done, or `[blocked]` with the reason, and add a line on how it was checked.

- [x] 1. **Add to calendar.** Guests and hosts get a calendar file with the confirmation, reschedule and cancellation emails, and an "Add to calendar" link on the confirmation page. Most hosts can't connect Google until Google approves the app. No duplicate event when Google already sent an invitation.
  - Done (D-087). Checked with unit and database tests (new, moved, cancelled, Google connected, Google down) and a real guest booking on dev at both widths, including the downloaded file. Not checked: how Gmail, Outlook and Apple Mail show the emailed file, because dev can't send email.
- [x] 2. **Host picks a new time.** From a booking's page the host moves it to another free time, with an optional message. The guest is emailed, and the calendar event and meeting link are kept up to date.
  - Done (D-088). Checked with database tests (times offered, emails, calendar event, two people moving it at once) and by moving a real booking on dev with a message, at both widths.
- [x] 3. **Hours for one date.** Set different or extra hours on a chosen date, on top of weekly hours and time off. Covered by slot tests, including clock changes.
  - Done (D-089). Checked with slot tests (both clock changes, far-off time zones, time off, opening hours), database tests, and on dev: opened a Saturday, saw only that Saturday offered to guests, then removed it. Both widths.
- [x] 4. **Daily limit.** An optional most-bookings-per-day on an event type, which holds when two people book at once.
  - Done (D-090). Checked with database tests (five people booking the same day at the same moment, days in the host's own time zone, cancelling, moving) and on dev: set a limit of 1 and saw the day with a booking close for guests. Both widths.
- [x] 5. **Guest phone number.** Phone-call event types ask for it. It shows on the booking, in the host's email and in the CSV.
  - Done (D-091). Checked with unit and database tests, and on dev: a bad number was refused, then a real booking showed the number in the list, on the booking page and in the CSV. Both widths. The host's email and calendar text are covered by a test, because dev can't send email.
- [x] 6. **Repairs in the background.** Retry calendar updates that failed, clear unpaid holds that ran out, and email the host once when Google needs reconnecting.
  - Done (D-092). Clearing unpaid holds and the one reconnect email already existed (D-079) and still pass their tests. New: failed calendar changes are tried again. Checked with unit and database tests (adding, moving, removing, a lost answer, cancelling while it's being added, waiting for a reconnect) and by looking at the messages on dev at both widths. Not tried against a real Google account, because dev has none connected.
- [x] 7. **Search bookings** by guest name or email, across upcoming, past and cancelled.
  - Done (D-093). Checked with unit tests and on dev with upcoming, past and cancelled bookings, including names with quotes, commas, accents, % and _. Both widths.
- [x] 8. **Handing bookings over.** When someone leaves a team, the owner can give their upcoming bookings to someone who is free, instead of cancelling them. Guests are told.
  - Done (D-094). Checked with database tests (its own group first, busy people skipped, nobody free, calendar event and Meet link moved, nobody chosen) and by removing someone from a throwaway team on dev: two bookings moved, one outside everyone's hours was cancelled, and each guest was told. Both widths.
- [x] 9. **Meetings that need everyone.** A team event type that offers only times when all its hosts are free, and blocks all of them. Update the landing page FAQ, which says this isn't possible yet.
  - Done (D-095). Checked with database tests (common hours, busy people, an unreadable calendar, three guests booking at once, moving, cancelling, unpaid holds, someone leaving, calendar events and links) and on dev with a throwaway team of three: a time one host had taken wasn't offered, the booking showed up once with all three hosts, and cancelling told the other two. Both widths. The landing page FAQ is updated. Not tried against real Google accounts.
- [x] 10. **Website embed.** A snippet that shows a booking page on another site. Only booking pages may be framed; the rest of the app stays protected.
  - Done (D-096). Edit an event type → “Add it to your website” gives the code. Checked by putting that code on a page at a different address: the calendar showed, a booking went through and was confirmed inside the frame, and the browser refused to frame the ordinary booking page and the app. Tests cover which addresses may be framed, and booking from another site, free and paid (with a stand-in for Stripe). The paid step wasn’t tried with real Stripe test checkout. Both widths, plus 320px.
- [x] 11. **Search and sharing basics.** Sitemap, robots file and a share image for the home page. Booking pages stay out of search results unless they already appear there on purpose.
  - Done (D-097). Checked the sitemap, robots file and tags each page sends on dev, that only the home page has the share image, and that every booking page address (short, `/b/`, confirmation, embed) says not to list it. Tests cover the same. The landing page was looked at in both widths. How the image looks in real apps can only be seen once it’s live.

## Rules

- **Branch:** work on `goal/scheduler-features`, made from `main`. One commit per finished item. Never push, merge to `main`, deploy or open a pull request.
- **Databases:** only the dev Supabase project (`agfwvmihdjmwftbvlefh`). Never production, never another project. New migrations are allowed on dev if they only add things; never edit one that's already applied, and never drop or rewrite data.
- **Secrets:** never print, move or commit keys. Leave `.mcp.json` out of commits.
- **Money and messages:** Stripe test mode only, with Stripe's test cards. No email to real people. Use example.com addresses.
- **Test accounts:** throwaway accounts on dev are fine. Delete them afterwards, along with test bookings, and leave Paul's own data as it was.
- **Coaching stays hidden.** No coaching words or screens where people can see them, and don't break the coaching code or its tests.
- **Scope:** only what's on the list. No new paid services, and no new packages unless an item can't be done without one. Write other ideas under "Noticed" below.
- **Decisions:** don't stop to ask. Pick the simplest sensible option and write it under "Decisions for Paul". If an item truly needs him, mark it blocked and go on to the next.
- **Copy:** plain, short, and only what works today. Free, Pro and Team limits are in `app/src/lib/billing/plans.ts`; new features are on every plan unless they need a team.
- **Cost:** work directly, without subagents. Read only what an item needs.

## Before each commit

From `app/`: `npm run typecheck`, `npx vitest run --project unit`, `npx vitest run --project db` and, with the dev server stopped, `npm run build`. New behaviour gets tests. Anything people can see is also tried in the browser on localhost:3100, at desktop and phone width.

The database tests need a throwaway Postgres in `TEST_DATABASE_URL`, never Supabase. To make one with Homebrew's Postgres 14 (`/opt/homebrew/opt/postgresql@14/bin`), in a temporary folder:

```bash
initdb -D pgdata -U postgres && pg_ctl -D pgdata -o "-p 55432" -l pg.log start && createdb -h localhost -p 55432 -U postgres sf_test
```

Then use `TEST_DATABASE_URL=postgres://postgres@localhost:55432/sf_test`, and stop it at the end.

## Decisions for Paul

- **1. Who gets a file.** Guests get either Google's invitation or our file, never both. A host whose Google Calendar is connected gets no file. When a host cancels a booking themselves they get no email, as before, so someone who added it by hand has to remove it by hand.
- **1. Links.** The confirmation page offers Google, Outlook and "Apple or other" (the file). The guest's private link is in the file, but not in the Google and Outlook links.
- **2. Refunds.** If the host moves a paid booking, the guest can cancel for a full refund right up to the start, whatever the refund cutoff was.
- **2. Hours.** The host can only pick times inside their weekly hours. To use another time, they change their hours for that date first (item 3).
- **3. What a date's hours replace.** They replace the weekly hours that day, including any hours set just for one business. Picking a date starts from the usual hours, so adding an extra block is quick. Up to a year ahead.
- **3. Time off wins.** If the date falls in time off, it stays blocked and the page says so when you save.
- **4. What counts.** Confirmed bookings and ones being paid for, of that event type only, in the host's own day. With a group, each person has their own count.
- **4. Hosts can go over it** when they move a booking themselves. Guests can't.
- **5. Always asked.** Every phone-call event type needs the guest's number, even when the host's details say “call me at…”.
- **5. In the CSV,** numbers starting with + have an apostrophe in front, like other cells that a spreadsheet could read as a sum.
- **5. Privacy Policy.** It now says we collect a phone number for phone-call bookings.
- **6. Late Meet links** are emailed to the guest automatically, and the host is told they don't need to send their own.
- **6. Deleted events.** If a host deletes a booking's event in Google Calendar and the booking is later moved, it's added again, since the booking is still on.
- **7. One list of results.** While searching, the Upcoming, Past and Cancelled tabs step aside and each result says which it is, latest first. The search is in the list view, not in Week or Month.
- **8. Who decides.** Only the owner can hand bookings over, when removing someone. If a person leaves by themselves, their bookings are still cancelled, and the leave screen now says to ask the owner to remove them instead.
- **8. Giving to whoever's free is the default** in the remove screen. Cancelling is still there.
- **8. Coaching sessions** aren't handed over. They're released as before.
- **9. Up to 10 hosts together**, because every one of their calendars is checked each time a guest looks.
- **9. One link.** The first host with Google Calendar (or Zoom) connected makes the meeting link, and everyone gets the same one.
- **9. Someone leaves the team.** Their joint bookings go ahead with the other hosts. The guest is told, and can cancel for a full refund.
- **10. Every plan can embed.** Free ones keep the “Powered by schedulefa.st” line, like the ordinary page.
- **10. One event type per snippet,** at a fixed height of 700 pixels, scrolling inside if it needs more. It’s plain HTML with no script, so it works in website builders that block scripts.
- **10. Embeds are always light,** even for visitors whose computers are set to dark, so they don’t clash with the site around them.
- **11. Booking pages stay out of search.** Someone who wants clients to find them on Google might want the opposite. A switch in settings could come later.
- **11. The sitemap lists four pages:** home, contact, privacy and terms.

## Noticed

- When an owner or administrator cancels a booking hosted by someone else, the host isn't emailed. They only see it in the app and in Google Calendar.
- Zoom changes that fail aren't tried again yet, only Google Calendar ones. Zoom isn't open to everyone until Zoom approves the app.
- Event types that only the removed person hosted are turned off, not handed over. The owner can turn them back on by picking another host.
- Fixed along the way: after an error in the event type form, ticked hosts looked unticked and would have been lost on the next save. Menus were already protected from this.
- Fixed along the way: on phones, the booking calendar was slightly wider than its card, so it sat off-centre.
- The snippet stops working if an event type’s link changes (visitors see “Online booking isn’t available here right now”). Forwarding old links would fix this for shared links too.
- Links to booking pages show our own description in message previews (“Share your link and let people book time with you…”). Guests would be better served by the event’s name, length and host.
- `/favicon.ico` doesn’t exist, so some older apps show no icon. The site’s real icon is an SVG, which browsers use.
