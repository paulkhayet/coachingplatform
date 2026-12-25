# Goal: make schedulefa.st beautiful

A design pass over every screen people see. Work through the list in order. It runs from most to least useful, so stopping partway is fine.
Background: `docs/PRODUCT_PLAN.md` (decisions D-077 to D-109), `app/README.md`. The last list is `docs/goals/2026-12-switching-from-calendly.md`.

## What beautiful means here

- **The same brand, better made.** Keep the logo, DM Sans, the indigo and the calm, light feel. This is a refinement, not a new look.
- **One thing leads.** On each screen it's obvious what to look at first. Fewer boxes inside boxes, and fewer lines.
- **Quiet.** Say less. Help appears where and when it's needed, not under every field.
- **Consistent.** The same thing looks the same everywhere: spacing, headings, page widths, buttons, fields, messages.
- **Good on a phone.** Phone width is designed, not just squeezed. Dark mode gets the same care as light.
- **Quick and gentle.** Small movements under 200 ms that explain what changed, and none for people who ask for less motion.

## List

Mark each one `[x]` done, or `[blocked]` with the reason, and add a line on how it was checked. What was seen on 2026-12-24 is in brackets, as a starting point. Look at each screen first and fix what's there, not only what's listed.

- [x] 1. **One set of controls.** Dropdowns, checkboxes, radio buttons, switches, time, date and number fields, messages, and page headings and widths that match everywhere. Later items use these. (15 files use the browser's own dropdowns and 16 its own checkboxes or radio buttons, so they look different in each browser. Settings starts further left than other pages, and the event type form is narrower.)
  - Done 2026-12-24 (D-110). Dropdowns, checkboxes, radio buttons, switches, longer answers, times, dates, units ($, minutes), messages and page headings each have one shared version, and every screen uses them. Settings now starts where other pages do. Checked in light and dark at desktop and phone width, with the menus open; unit tests cover reading typed times.
- [x] 2. **The booking pages guests see.** The list of event types, choosing a length, day and time, the details form, the confirmation, requests, payment, moving and cancelling, and the same pages inside someone's website. This is what most people will ever see of us. (In dark mode the calendar sits in a darker box. The list page is one thin card on an empty page.)
  - Done 2026-12-24 (D-111). The list of event types and the booking page share one frame. One calendar is used for booking and for moving a booking. Confirmations, requests and the page for changing a booking open with what happened, then the date, then the rest. Tried for real on dev: a mistake, booking, moving, cancelling, and booking inside an embed with the host’s color.
- [x] 3. **The event type form.** The most-used settings come first. The rest are folded away, each with a short summary, such as "4 hours' notice, up to 30 days ahead". Saving is always in reach, and a mistake opens the part it's in. (It's one very long page of boxes inside a box, and notice is typed as "240" minutes.)
  - Done 2026-12-24 (D-112). Name, link, length, place, description and hosts are always open. Hours, scheduling rules, guests, price, questions and reminders fold into rows that say what they’re set to. The on/off switch and Save stay at the bottom of the screen. A mistake opens its part and puts the cursor on it. Tried for real on dev: a mistake, fixing it, saving, and changing between one length and several.
- [x] 4. **Availability.** The whole week fits on one screen, and each day is easy to read. Same for time off, single dates and an event type's own hours. (Each day takes two rows because "Add hours" has its own, and the times are the browser's own fields.)
  - Done 2026-12-24 (D-113). Each day is one line, so the whole week fits on one screen. An event type’s own hours and a business’s opening hours look the same. Single dates and time off are short lists with one button each, and “Next 7 days” is a small week. Tried for real on dev: overlapping hours, saving twice, a single date, and adding and removing time off.
- [x] 5. **Today.** Your next bookings and your link lead. (A finished setup list still fills the top half, and "10:00 AM – 11:00 AM" breaks across two lines.)
  - Done 2026-12-24 (D-114). Requests and the next bookings lead, grouped by day, with your link beside them (or right under the greeting on a phone). The setup list only shows until people can book you. What’s optional after that is a small “When you’re ready” card. Tried on dev: opening a booking from anywhere on its row, and copying links.
- [x] 6. **Bookings.** The list, week and month views, one booking's own page, and booking for a guest. Days are easy to scan and each booking's state is clear at a glance.
  - Done 2026-12-24 (D-115). The list groups bookings by day like Today does, guest first, with Join on today's calls. Tabs or dates, search and List/Week/Month share one toolbar. On a phone, Week opens on the day you’re looking at and Month shows a dot for each booking. A booking’s own page leads with when it is and Join, then who, then ways to change it. Tried on dev: searching, booking for a guest with a wrong email first, moving it and cancelling it.
- [x] 7. **The rest of the app.** Event types, Team, Settings, Plan, the menu, and the first screens after signing up. At most one upgrade message on a screen. (Event types shows two.)
  - Done 2026-12-24 (D-116). On a phone the menu is a bar along the bottom, and the top shows which account you’re in. On a computer the empty top bar is gone, and dark mode and signing out are under your name. Event types are one list, each with Copy link. Team is one list of people, including who’s been invited. Settings has fewer boxes, Save sits next to what it saves, and Plan leads with the price. Free accounts see one upgrade message at most. Tried on dev: names, links (with mistakes), opening hours, inviting, removing, copying, archiving and restoring.
- [x] 8. **Home page and signing in.** Going from the home page to signing in, and into the app, feels like one product. (The home page has black buttons and is always light. The next page has indigo buttons and may be dark.) The home page also looks right between phone and desktop width, and its pictures match the new screens.
  - Done 2026-12-24 (D-117). The home page is made from the app’s own buttons, colors and logo, and follows light and dark mode. The logo stays in the same spot on the home page, signing in, the first screens, contact, legal and “page not found”. Its pictures are the new booking page, event types, confirmation and bookings, and they rearrange on a phone instead of shrinking. Tried on dev: signing in and up with mistakes, the email link, and contact. Checked from 320 to 1280 px.
- [x] 9. **Emails.** Confirmations, changes, cancellations, reminders and requests share one design that matches the booking pages, including the host's color. Checked at phone width, and still clear when an email app forces dark mode or blocks pictures.
  - Done 2026-12-24 (D-118). Every email shares one design made like the booking pages: who it’s from, what happened, the date as a small calendar leaf in the host’s color, the facts, then one button. Pictures of 18 kinds of email at 640 and 375 px, light and dark, plus phone width with dark forced on and with the logo blocked. They were looked at in a browser, not in real mail apps, and none were sent.
- [x] 10. **Waiting, empty and going wrong.** Pages show their shape while they load. Empty lists say what to do next. Errors and "not found" pages look like ours. (None of the 59 pages has a loading state.)
  - Done 2026-12-25 (D-119). Every page in the app shows its title and outline as soon as it’s pressed: about 20 ms in a production build on this Mac, where nothing changed for a second or more before. Tabs, search and guest links show they’re working. Booking pages show who and what first, and the open times follow. Error and “not found” pages share one look, in the app, outside it and inside embeds, and empty lists say what to do next. Tried on dev: moving between pages, booking inside an embed, moving a booking, and links that lead nowhere (still 404).
- [x] 11. **Last look.** Every screen in light and dark at 375, 768 and 1280 px, with no data, a lot of data, very long names and the host's own color. Working by keyboard with a visible focus, and text contrast of at least 4.5 to 1.
  - Done 2026-12-25 (D-120). Every main screen pictured at 375, 768 and 1280 px in light and dark, including an account with nothing in it and one with 24 event types, 160 bookings and very long names. A script measured the contrast of every word and looked for text past the edge, buttons without a name and page errors, and then the pictures were looked at. Fixed: long names pushing pages wider than the screen, event lengths losing their number on a tablet, month view showing times but no names on a tablet, a faint outline when using the keyboard, and hard-to-read text on red buttons in dark mode and on places left in a group event. Tried by keyboard alone on dev: booking a time (with a mistake first), menus, and folding sections.

## Rules

- **Branch:** work on `goal/beautiful`, made from `main`. This file, the move of the old list and `docs/GOOGLE_REVIEW.md` aren't committed yet, so include them in the first commit. One commit per finished item. Never push, merge to `main`, deploy or open a pull request.
- **Design only.** Everything that works today still works the same way, and every setting is still there. No new features. Write ideas under "Noticed".
- **No database changes.** If an item seems to need one, find another way or write it under "Noticed".
- **Databases:** only the dev Supabase project (`agfwvmihdjmwftbvlefh`), for looking at screens. Never production.
- **Google's review:** don't change the app's name, logo, or the home page's links to the privacy policy and terms. Keep the wording on the Google Calendar card in Settings → Integrations, and what the home page says the app does. If a button named in `docs/GOOGLE_REVIEW.md` changes, update that file.
- **Coaching stays hidden.** No coaching words or screens where people can see them, and don't break the coaching code or its tests. Coaching screens can pick up the shared controls, but don't spend time on them.
- **Embeds:** booking page changes also have to work in `/embed/…` (D-096), and stay light there.
- **The host's color** (D-108) keeps working on guest pages and emails, and stays readable.
- **Speed:** pages don't get slower. No new packages unless an item can't be done without one, no new fonts, and no large pictures.
- **Secrets, money and messages:** never print, move or commit keys. Leave `.mcp.json` out of commits. Stripe test mode only. No email to real people. Use example.com addresses.
- **Test accounts:** throwaway accounts on dev are fine. Fill one with a realistic busy week. Delete them afterwards, along with their bookings, and leave Paul's own data as it was, including Coach Paul, Test Tutoring Agency, `test@example.com` and `qa.coach@example.com`.
- **Decisions:** don't stop to ask. Pick the simplest option that fits "What beautiful means here" and write it under "Decisions for Paul". If an item truly needs him, mark it blocked and go on to the next.
- **Copy:** plain and short. Shorten it where it helps, without changing what's promised.
- **Cost:** work directly, without subagents. Read only what an item needs, and use small screenshots.

## Before each commit

1. **Pictures.** Take the item's main screens before starting and after finishing, at desktop and phone width. Look at the "after" ones critically, and do at least one more round of fixes. Keep the pairs in a temporary folder, not in the repo.
2. **Try it.** Use the changed screens in the browser on localhost:3100: fill them in, make a mistake, save, and use the keyboard.
3. **Run the checks.** From `app/`, side by side: `npm run typecheck`, `npx vitest run --project unit` and, with the dev server stopped, `npm run build`. Run `npx vitest run --project db` if server code changed, and once at the end.

The database tests need a throwaway Postgres in `TEST_DATABASE_URL`, never Supabase. To make one with Homebrew's Postgres 14 (`/opt/homebrew/opt/postgresql@14/bin`), in a temporary folder:

```bash
initdb -D pgdata -U postgres && pg_ctl -D pgdata -o "-p 55432" -l pg.log start && createdb -h localhost -p 55432 -U postgres sf_test
```

Then use `TEST_DATABASE_URL=postgres://postgres@localhost:55432/sf_test`, and stop it at the end.

At the very end, put the before and after pictures side by side on one page and show it to Paul.

## Decisions for Paul

- **Refine, not redesign.** Paul chose this on 2026-12-24, before the work started.
- **Times are typed or picked in 15-minute steps.** Without am or pm it guesses the working day: “9” is 9 AM, “5” after 9 AM is 5 PM.
- **Reschedule and Cancel are buttons on the guest’s page now.** The calendar opens when they press Reschedule, instead of always being on the page.
- **The refund rule only shows once there’s a price.** It’s kept while it’s hidden.
- **“+” starts after the day’s last hours.** On a 9 to 5 day it used to add 1 to 5, which overlaps and couldn’t be saved.
- **Today lists the next 8 bookings, not 5,** so a busy day shows whole.
- **The bookings list no longer repeats what the booking’s own page says:** the guest’s answers and note, their email (it shows when you search), and that it’s on Google Calendar or the link was sent. Problems with the calendar or link still show in the list.
- **A booking’s private link is copied, not printed.** The page used to show the start of the link. Now it’s a Copy link button.
- **Signing out and dark mode moved into menus:** under your name at the bottom left on a computer, and under More on a phone.
- **An event type’s price only shows in the list when there’s something to charge with,** as before, but small instead of the biggest thing on the card. Its description and full link are on its own page.
- **The team’s free times are folded,** one row per person that says when they’re next free. Opening it shows the week.
- **The three steps under “How it works” are all shown, each beside its picture,** instead of behind tabs. On a phone the picture used to be below all three.
- **No menu button on the home page on phones:** Sign in and Get your link are always in view, and the links to parts of the page are at the bottom.
- **“Reschedule or cancel” is a quiet button in emails,** as it is on the booking page. Buttons in the host’s color are kept for something that needs doing, such as paying or answering a request.
- **A business’s logo sits on a white plate in dark mode,** because we can’t tell whether a logo is dark.
- **Coaching pages use Today’s outline while they load,** rather than one each.
- **In month view, narrow days show who, not when.** The time is in the booking and when you point at it.

## Noticed

- **Copying one day’s hours to other days** would save the most typing on Availability.
- **An “all day” choice for time off.** Today a full day is midnight to midnight.
- In a team, the bookings list doesn’t say who’s hosting. It didn’t before either.
- The emails haven’t been seen in Gmail, Outlook or Apple Mail. Book yourself once on the live site after this goes out, and look at it on your phone.
