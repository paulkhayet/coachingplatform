import { MAX_AUTO_EMAILS } from '@/lib/booking/auto-emails'
import { MAX_REMINDERS } from '@/lib/booking/reminders'
import { EMAIL_SENDER } from '@/lib/site'
import type { Section } from './guides'

export const emails: Section = {
  id: 'emails',
  title: 'Emails',
  about: 'What we send your guests and you, and how to make it yours.',
  guides: [
    {
      name: 'which-emails-go-out',
      title: 'Which emails go out, and when',
      description: 'Everything we send about a booking, and who gets it.',
      words: 'notifications confirmation email list what emails sent alerts host guest notify',
      related: ['reminders', 'your-color', 'spam'],
      body: `
You don’t have to set anything up. These go out by themselves on every plan:

| When | Your guest gets | You get |
| Someone books | **Booked**: the details, and a button to move or cancel | **New booking**: who it is and their answers |
| Someone asks for a time you have to accept | **Request sent** | **Request**, with a button to answer |
| You accept, and it has to be paid for | A link to pay | Nothing |
| You decline, or time runs out | **Not booked**, with a way to pick another time | A note, unless you declined it yourself |
| The guest moves it | **New time** | **Rescheduled** |
| You move it | **New time**, with your message | Nothing |
| Anyone cancels | **Cancelled**, and whether they’re refunded | **Cancelled**, if it was the guest |
| Someone else takes over as host | **New host** | Both hosts are told |

Anyone a guest brings along gets the invitation and any changes too.

## Emails you can add

With Pro or Team, you can also send [reminders and emails in your own words](/help/reminders), like a thank-you afterwards.

## When a guest replies

It goes to the host’s own email address, not to us. So a guest can answer any of these emails to reach you.

## Calendar invitations

If the host has connected Google Calendar, the guest may also get Google’s own invitation. Otherwise, our emails have a file that adds the meeting to any calendar.

## Can I turn them off?

No. Your guest needs their confirmation, and you need to know who’s coming. If they fill your inbox, make a filter in your email for subjects that start with “New booking”.
`,
    },
    {
      name: 'reminders',
      title: 'Reminders and automatic emails',
      description: 'Send emails before and after a meeting, in your own words.',
      words: 'reminder follow up thank you automation workflow email sequence custom message before after notification template',
      needs: 'reminders',
      related: ['which-emails-go-out', 'no-shows', 'after-booking'],
      body: `
## Remind guests before they come

1. Open the event type, then **Reminder emails**.
2. Choose when to send the first one, such as a day before.
3. Choose **Add a reminder** for another. You can have up to ${MAX_REMINDERS}, from 30 minutes to a week before.
4. Under **Your own words**, say what to bring or where to park, if it helps.
5. Choose **Save changes**.

Each one has the time, the place, and a button to move or cancel. New event types already send one a day before.

![Reminder emails set for a day before and an hour before, with a note for guests](reminders)

## Send emails in your own words

1. Open the event type, then **Automatic emails**.
2. Choose **Add an email**, and pick one to start from or write your own.
3. Set when it goes out: after they book, before it starts, after it’s over, after it’s cancelled, or when they don’t show up.
4. Change the **Subject** and **Message**.
5. Choose **Save changes**.

You can have up to ${MAX_AUTO_EMAILS} for each event type.

![A thank-you email that goes out an hour after a meeting, with its subject and message](automatic-emails)

## Put in the guest’s name for you

Type \`{name}\`, \`{event}\` or \`{host}\` in a subject or message, and we fill in the right words for each guest.

## Ask them to book again

Tick **Add a button to book again**. Guests who already have another booking with you don’t get that email.

## See what guests get

As you type, **What guests get** shows the email. Choose **Send me a test** to have it land in your own inbox.

## Good to know

- An email you add only goes to people who book, meet or cancel after that. Nobody from last month hears from you.
- Emails go out within 15 minutes of the time you set.
- Someone who books after a reminder’s time has passed doesn’t get that one.
- Emails about a meeting that’s over have a link at the bottom to stop them. Confirmations and reminders still arrive.
`,
    },
    {
      name: 'your-color',
      title: 'Your color, photo and logo',
      description: 'Make your booking pages and emails look like yours.',
      words: 'branding brand logo theme colour customize design powered by remove branding white label photo',
      needs: 'brandColor',
      related: ['your-profile', 'business-details', 'put-it-on-your-website'],
      body: `
## Your color

1. Open **Settings → Booking page**. For a business, it’s **Settings → Business**.
2. Under **Your color**, pick one or type its code, like \`#0f766e\`.
3. Look at the examples in light and dark, then save it.

It’s used for buttons and links on your booking pages, in the calendar on your website and in emails to guests. We choose black or white for the words on it, whichever is easier to read. **Go back to our color** undoes it.

![Choosing a color, with buttons shown in light and dark](your-color)

## Your photo or logo

- On your own account, guests see your photo. Add it in **Settings → Profile**.
- For a business, they see its logo. Add it in **Settings → Business**.

These work on every plan, and show at the top of your booking page and your emails.

## “Powered by schedulefa.st”

It’s at the bottom of booking pages and emails on the free plan. With Pro or Team it goes away by itself. There’s nothing to turn off.
`,
    },
    {
      name: 'spam',
      title: 'Emails that land in spam',
      description: 'What to do when you or a guest can’t find an email.',
      words: 'junk spam folder not delivered missing email deliverability promotions whitelist allow blocked',
      related: ['which-emails-go-out', 'no-email', 'find-bookings'],
      body: `
1. Look in the spam or junk folder, and in Gmail’s Promotions and Updates tabs.
2. Open the email and mark it “not spam”.
3. Add ${EMAIL_SENDER} to your contacts, so the next ones arrive.

If a guest can’t find theirs, they can do the same. Send them [I didn’t get the email](/help/no-email).

## Help a guest who has nothing

Open their booking in **Bookings**:

- Check their email address for a typo. If it’s wrong, cancel the booking and [book them in again](/help/book-for-a-guest) with the right one.
- Copy their private link from the booking, and send it to them yourself. They can see, move or cancel it there.

## If your work email blocks us

Ask your IT team to allow messages from schedulefa.st. Every email we send comes from ${EMAIL_SENDER}, and is signed so that mail services can check it’s really from us.

## If nothing arrives at all

[Tell us](/support) which address, and roughly when. We can see whether it was delivered.
`,
    },
  ],
}
