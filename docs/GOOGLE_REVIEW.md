# Google approval: video script and form answers

Google has to approve schedulefa.st before everyone can connect Google Calendar and Google Meet. **Submitted on 2026-12-26 and approved on 2026-12-29.** What’s left is under “After they approve it”.

| What Google needs | Where it stands |
|---|---|
| App published, branding verified, home page, privacy and terms links | Done |
| Permissions listed on Google match the ones the app asks for | Done. Only one needs approval: adding, changing and deleting events on calendars the person owns |
| Why we need it | Done. The new text below was sent |
| Demo video | Done, unlisted on YouTube. The link is on Google Cloud, not here, because this project is public and the video shows private details. It doesn’t show a busy time blocking a booking, so Google may ask for that |
| Submit | Done on 2026-12-26 |
| Google’s first email | Came on 2026-12-28: a general checklist. Answered the same day. Home page and branding have passed; the privacy policy is next |
| Reviewers’ test account | Made on 2026-12-28, and allowed to connect Google Calendar |

The status is on Google Cloud, under Verification Center. While it was under review, we agreed to:

- Leave the app’s name, logo, links, permissions and publishing status on Google Cloud alone.
- Avoid visible changes to sign-in, the Google Calendar card in Settings and booking pages, because Google compares the video with the live site.
- Keep the video up. Make it private once Google approves.

## Answering the first email

Sent on 2026-12-28, after comparing everything on the checklist with the code, the live site and Google Cloud. The steps are kept in case Google asks again:

1. **Put the updated privacy policy live.** Done on 2026-12-28. It now says which providers handle Google Calendar data, that we store the Google account’s ID, and what’s deleted on disconnecting. The reply mentions this.
2. **Paul: make the reviewers’ account.** Done on 2026-12-28. Sign up on the live site with an address you can open, such as your own with `+google` before the @, and a password used nowhere else. Confirm the email and finish the setup. Don’t connect a calendar.
3. **Paul: let that account connect Google Calendar.** Done on 2026-12-28. In Vercel, for Production, add the address to `GOOGLE_CALENDAR_TESTERS`, after a comma, keeping your own. Then redeploy.
4. **Check it works.** Done by Paul on 2026-12-28. Signed in to that account, Settings → Integrations shows “Connect Google Calendar”, not “coming soon”.
5. **Paul: put the address and password in the reply, then send it.** Done on 2026-12-28. Never put them in this file: this project is public.

Keep that account until Google approves.

The two sections about recording are kept in case Google asks for another video.

## Before you record

1. **Tidy the page you’ll show.** Done on 2026-12-24: the public Coach Paul page only has “30-minute meeting”, on Google Meet.
2. **Disconnect Google Calendar** in Settings → Integrations, so the video can show it being connected. Then sign out.
3. **Set Google to English.** Use an account whose language is English.
4. **Hide what’s private.** Google’s reviewers will see your calendar. Pick a quiet day next week and use Day view. Step 5 also shows the names of all your calendars, including ones other people share with you. Close other tabs and turn on Do Not Disturb.
5. **Have a second email address ready** to be the guest.

Use the live site, www.schedulefa.st, not localhost. Keep the address bar visible the whole time.

## The video, about 4 minutes

Record with Shift + Command + 5 → Record Entire Screen. Talking is optional. If you don’t talk, go slowly and stop for a few seconds where it says **pause**.

1. **Home page.** Open www.schedulefa.st. Scroll down slowly to the Privacy Policy link at the bottom.
2. **Sign in.** Click Sign in, then **Continue with Google**, and choose your account.
3. **Our explanation.** Go to Settings → Integrations. **Pause** on the Google Calendar card, which says what we do with the calendar.
4. **Google’s screens.** Click **Connect Google Calendar**.
   - Click in the address bar and show the part that says `client_id=`. **Pause.** It’s usually on the first Google page, where you choose an account.
   - On “Google hasn’t verified this app”, click Advanced, then the link to go to schedulefa.st. Google expects to see this screen.
   - On the permissions screen, check the language at the bottom left is English. Show the name schedulefa.st and all three calendar permissions. **Pause.** Tick all three and continue.
5. **The list of calendars.** Back in the app, show the calendars to check for conflicts and the one bookings go to. Click **Save calendar settings**.
6. **Busy times.** In Google Calendar, add an event called “Busy” from 10 to 11 AM on your quiet day. Then open your booking link in a private window and pick that day. Show that 10:00 and 10:30 aren’t offered, then show that they are on another day.
7. **Adding an event.** Book a free time on the quiet day, using the second email address. In Google Calendar, refresh and open the new event. Show the guest and the Google Meet link. **Pause.**
8. **Changing it.** Open the link in the guest’s confirmation email. Click **Reschedule** and choose another time that day. In Google Calendar, show that the event moved and “Busy” didn’t.
9. **Deleting it.** Go back to the guest’s page and cancel. In Google Calendar, show that the booking is gone and “Busy” is still there. **Pause.**
10. **Disconnecting.** In Settings → Integrations, click **Disconnect Google Calendar** and show the message that our access was revoked.

Afterwards, connect Google Calendar again and delete the “Busy” event.

## Upload it

Put it on YouTube with visibility set to **Unlisted**, titled “schedulefa.st: Google Calendar demo for app verification”. Then send the link to Claude.

## New text for “How will the scopes be used?”

Replaces the saved text, which calls schedulefa.st “scheduling software for coaching and tutoring businesses” and doesn’t mention Google Meet. 949 of 1,000 characters.

> schedulefa.st is a scheduling app: people share a booking link and guests pick an open time. Users connect Google Calendar so bookings stay in sync. With calendar.events.owned, when a guest books, reschedules or cancels, we create, update or delete that booking's event on the calendar the user chose, with a Google Meet link if they want one. We only touch events schedulefa.st created, never the user's other events. Busy times come from calendar.freebusy and the calendar list from calendar.calendarlist.readonly, both non-sensitive. We chose calendar.events.owned over calendar.events because it is limited to calendars the user owns. Narrower scopes don't work: calendar.app.created can't add bookings to the calendar people already use, and calendar.freebusy can't create events. Data is used only for these features, never sold or used for ads or AI training, and handled under the Google API Services User Data Policy, including Limited Use.

## What Google might ask

- **Why are there two supabase.co addresses?** Supabase runs our sign-in, and Google sends people back through it. One is the live site and one is for testing. Branding was verified with both listed.
- **Why is there a localhost address?** It’s for testing on our own computer. Google recommends a separate project for testing. If they insist, we can move testing to its own project.

## After they approve it

1. Done on 2026-12-29: in Vercel, set `GOOGLE_CALENDAR_OPEN` to `true` for Production, then redeploy. Everyone can then connect, and the home page stops saying Google is still reviewing the app.
2. Make the demo video private. Google has finished with it.
3. The reviewers’ test account can go once everyone can connect.
4. Don’t change the app’s name, logo, links or permissions on Google Cloud without checking first. Google says any change to the consent screen, or a new permission, needs another review.
