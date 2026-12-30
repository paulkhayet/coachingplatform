import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import type { Section } from './guides'

export const bookings: Section = {
  id: 'bookings',
  title: 'Bookings and contacts',
  about: 'Who’s coming, what they told you, and what to do when plans change.',
  guides: [
    {
      name: 'find-bookings',
      title: 'See, move and cancel bookings',
      description: 'Everything booked with you, and how to change one.',
      words: 'reschedule cancel meeting list calendar week month view upcoming past change host search refund',
      related: ['book-for-a-guest', 'no-shows', 'refunds', 'download-bookings'],
      body: `
Open **Bookings**. Choose **List**, **Week** or **Month** to see them your way. In the list, **Upcoming**, **Past** and **Cancelled** are along the top, and you can search by a guest’s name or email.

![The Bookings page in week view, with each booking at its time](bookings-week)

Choose a booking to see who it’s with, how to join, their answers and any note they left.

## Move a booking

1. Open the booking. Next to **Move it**, choose **Pick a new time**.
2. Pick one of your free times.
3. Add a message if you like, then choose **Move and email them**.

Your guest is told straight away, and can pick another time if the new one doesn’t suit them.

To let them choose instead, copy their private link from the bottom of the booking and send it to them.

## Cancel a booking

1. Open the booking. Under **Cancel it**, choose **Cancel this booking**.
2. Add a message if you like. It goes in the email your guest gets.
3. Choose **Yes, cancel it**. If they paid, the button says **Cancel and refund**, and they get all of it back.

A cancelled booking can’t be brought back, but you can [book them in again](/help/book-for-a-guest).

## Hand it to someone else

On a team, **Change it** also lets you choose another host, at the same time or a new one. The guest and both hosts are told.

## Group events

A session shows once, with how many are coming. Open it to see everyone. Choose **Cancel the whole session** to call it off for everyone, or open one guest to cancel only their place. A session can’t be moved.

## More than one account

If you have your own account and a business, choose **All my accounts** to see everything you host in one place.
`,
    },
    {
      name: 'book-for-a-guest',
      title: 'Book for a guest',
      description: 'Someone called or emailed? Put the meeting in for them.',
      words: 'add booking manually on behalf phone create appointment client admin book them in walk-in',
      related: ['find-bookings', 'contacts', 'one-off-meetings'],
      body: `
1. Open **Bookings** and choose **Book for a guest**. Or press an empty spot in **Week** view.
2. Choose the event type, and the length if it has several.
3. Pick a time, up to ${MAX_LOOKAHEAD_DAYS} days ahead.
4. Type the **Guest’s name** and **Guest’s email**. If it’s a phone call, their number too.
5. Choose **Book and email them**.

They get the same confirmation as anyone who books, with a button to move or cancel it.

![Booking for a guest: the event type, a time, and the guest’s name and email](book-for-a-guest)

## What’s different when you do it

- Minimum notice and daily limits don’t apply to you.
- It’s booked at once, even if you usually accept each booking first.
- It’s free for the guest, even if the event type has a price. Collect the money another way, such as an [invoice](/help/invoices) or a [payment link](/help/payment-links).

## Outside your usual hours

With Pro or Team, tick **Show times outside the usual hours** to see every time you’re free, early or late.

## Book someone who’s been before

Open them in [Contacts](/help/contacts) and use the button at the top. Their details are filled in.
`,
    },
    {
      name: 'no-shows',
      title: 'When a guest doesn’t show up',
      description: 'Mark it, and send a “Sorry we missed you” by itself.',
      words: 'no-show no show missed absent did not attend attendance late',
      related: ['reminders', 'after-booking', 'analytics'],
      body: `
1. Open the booking, any time after it starts.
2. Choose **Mark as a no-show**.

Pressed it by mistake? Choose **Undo**.

The guest isn’t told, unless you’ve set up an email for it. In a group event, open the session and mark each person.

## Email them automatically

1. Open the event type, then **Automatic emails**.
2. Choose **Sorry we missed you**, and change the words if you like.
3. Choose **Save changes**.

It goes out half an hour after you mark a no-show, with a button to book again. If they reply to say they were there after all, undo it within that half hour and it isn’t sent. Automatic emails are part of Pro and Team.

## Have fewer of them

- Send a [reminder](/help/reminders) the day before and an hour before.
- Say what you expect in a [cancellation policy](/help/after-booking).
- Take [payment](/help/charge-for-a-booking) when they book.
- Set a shorter **Booking window**. People forget what they booked weeks ago.
`,
    },
    {
      name: 'contacts',
      title: 'Contacts and private notes',
      description: 'Everyone who has booked, what they’ve booked, and what you want to remember.',
      words: 'crm client list customers people history notes address book guests directory',
      needs: 'contacts',
      related: ['book-for-a-guest', 'client-links', 'your-details'],
      body: `
1. Open **Contacts**. On a phone, it’s under **More**.
2. Search by name or email, or scroll through the list.
3. Choose someone to see their details and everything they’ve booked.

People are added by themselves when they book. There’s nothing to import or keep up to date.

![A contact, with their details, a private note, and their bookings](contact)

## Keep a note

Type in **Private notes** and choose **Save notes**. What you talked about, what to bring up next time, how they like their coffee. The guest never sees it.

On a team, everyone can read and change it, and it says who changed it last.

## Book them again

The button at the top of their page books them again. Their details and what they had last time are filled in.

## Who sees which contacts

On your own account, only you. In a business, everyone on the team sees its contacts and their notes. Your own account and your business have separate lists.
`,
    },
    {
      name: 'download-bookings',
      title: 'Download your bookings',
      description: 'Get every booking as a file you can open in a spreadsheet.',
      words: 'export csv excel google sheets numbers report backup data accounting',
      related: ['find-bookings', 'your-data', 'webhooks'],
      body: `
1. Open **Settings → Account**.
2. Under **Download your bookings**, choose **Download CSV**.
3. Open the file in Excel, Google Sheets, Numbers or any other spreadsheet.

It has every past, upcoming and cancelled booking, one on each line.

## What’s in it

- The date, start, end and length, in your time zone
- The event type, and whether it went ahead, was cancelled or was a no-show
- The guest’s name, email, phone number and time zone, and anyone they brought
- Their answers and note
- What they paid

## Good to know

- With a business as well as your own account, the file is for the one that’s open. Switch, then download the other.
- It’s a copy from that moment. To keep other software up to date, use [webhooks](/help/webhooks).
- It has people’s personal details in it, so keep it somewhere safe.
`,
    },
  ],
}
