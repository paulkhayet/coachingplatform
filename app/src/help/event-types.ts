import { ANSWER_DAYS } from '@/lib/booking/answers'
import { MAX_PLACES } from '@/lib/booking/group'
import { MAX_LENGTHS } from '@/lib/booking/lengths'
import { MAX_OTHERS } from '@/lib/booking/others'
import { MAX_QUESTIONS } from '@/lib/booking/questions'
import { zoomNote } from './facts'
import type { Section } from './guides'

export const eventTypes: Section = {
  id: 'event-types',
  title: 'Event types',
  about: 'What people can book with you: how long it is, where you meet, what to ask and more.',
  guides: [
    {
      name: 'make-an-event-type',
      title: 'Make or change an event type',
      description: 'Set up something people can book, with its own link.',
      words: 'create new edit meeting type appointment service duplicate copy booking page link',
      related: ['where-you-meet', 'booking-rules', 'share-your-link', 'charge-for-a-booking'],
      body: `
1. Open **Event types** and choose **New event type**.
2. Give it a **Name** your guests will understand, like “Intro call”.
3. Set the **Length** in minutes.
4. Choose **Where** you’ll meet.
5. Add a **Description** if it helps: what it’s for, and anything guests should bring.
6. Choose **Create event type**.

It has its own link now. **Copy link** is next to it in the list.

![The form for an event type: its name, link, length, where to meet and description](event-type-form)

To change one, open it from the list, change what you like and choose **Save changes**. Bookings you already have stay as they were.

## The rest of the settings

Everything else is folded away, and each part says how it’s set now. Open the ones you need:

| Part | What it’s for |
| **Hours** | [Your usual hours](/help/weekly-hours), or hours just for this |
| **Scheduling rules** | [Notice, how far ahead, gaps and limits](/help/booking-rules) |
| **Guests** | [Several guests at once](/help/group-events), [accepting bookings yourself](/help/accept-bookings), and a cancellation policy |
| **Price** | [Charging for it](/help/charge-for-a-booking) |
| **Questions for guests** | [What guests are asked](/help/questions-for-guests) |
| **After booking** | [What guests see once they’ve booked](/help/after-booking) |
| **Reminder emails** and **Automatic emails** | [Emails before and after the meeting](/help/reminders) |

## Make one like another

Choose **More** next to the one you have, then **Duplicate**. The copy starts turned off, so you can change it before anyone sees it.

## Change its link

Edit **Link** and save. The old link keeps working and goes to the new one.

## If something isn’t right

### Guests can’t book it

Look at the bottom of the form. If it says **Guests can’t book it yet**, choose **Save and turn on**. On the free plan, one event type can be on at a time, so turning this one on turns the other off.
`,
    },
    {
      name: 'where-you-meet',
      title: 'Choose where you meet',
      description: 'Google Meet, your own video link, a phone call or a place.',
      words: 'location google meet zoom teams webex video link phone in person address office call',
      related: ['google-calendar', 'zoom', 'make-an-event-type'],
      body: `
1. Open **Event types**, then the event type.
2. Under **Where**, choose one of the options below.
3. Fill in the box under it, if there is one, and choose **Save changes**.

| Where | What your guest gets |
| **Google Meet** | A link made for that booking. [Connect Google Calendar](/help/google-calendar) first |
| **Zoom** | A link made for that booking, with your Zoom account |
| **Video call link** | The link you type, the same one for every booking |
| **Phone call** | Whatever you say, like “I’ll call you”. They’re asked for their number |
| **In person** | The address you type |

${zoomNote ? `> ${zoomNote}\n` : ''}
Guests see the details once they’ve booked, on the page and in their emails. Before that, they only see what kind of meeting it is.

## Use any other video app

Choose **Video call link** and paste the link to your own room. Any app with a link works.

If you make a new link for each meeting, say so instead: “I’ll email you the link before we meet.” Then send it once someone books.

## When you host with other people

If bookings go to whoever’s free, each host can meet somewhere of their own. Read [Event types with several hosts](/help/share-an-event-type).

## If something isn’t right

### A booking has no Google Meet link

The person hosting hadn’t connected Google Calendar when it was booked. The event type says so at the top. Connect it in **Settings → Integrations**, and new bookings get one.

### You changed it, but old bookings still say the old place

That’s on purpose, so nobody’s plans change without them knowing. Email those guests yourself.
`,
    },
    {
      name: 'questions-for-guests',
      title: 'Ask guests questions',
      description: 'Find out what you need to know before you meet.',
      words: 'intake form custom fields survey answers required phone number notes',
      related: ['make-an-event-type', 'find-bookings', 'routing-forms'],
      body: `
1. Open the event type, then **Questions for guests**.
2. Choose **Add a question** and type it.
3. Pick the kind of answer.
4. Tick **Required** if they have to answer.
5. Choose **Save changes**.

![Four questions in an event type, each with its kind of answer and whether it’s required](questions)

You always get their name and email, and their phone number if it’s a phone call. You can add up to ${MAX_QUESTIONS} questions of your own.

## Kinds of answer

| Kind | Good for |
| **Short answer** | A name, a website, a number |
| **Paragraph** | “What would you like to talk about?” |
| **One choice** | Picking one from your list |
| **Several choices** | Ticking all that apply |

**Let guests add a note** puts one more box at the end: “Anything else you’d like to share?”

## Where you see the answers

They’re in the email you get about the booking, on the booking itself, and in the file when you [download your bookings](/help/download-bookings).

## Good to know

- Ask only what you need. Every extra question means fewer people finish booking.
- Changing a question doesn’t change the answers you already have.
- Don’t ask for passwords, card numbers or medical details.
- To send people to different event types depending on what they say, use a [routing form](/help/routing-forms).
`,
    },
    {
      name: 'several-lengths',
      title: 'Offer several lengths',
      description: 'Let guests choose between, say, 30, 45 and 60 minutes.',
      words: 'duration multiple durations length options choose how long price per length',
      needs: 'severalLengths',
      related: ['charge-for-a-booking', 'make-an-event-type'],
      body: `
1. Open the event type.
2. Next to **Length**, choose **Let guests choose from several**.
3. Type the first length in minutes. Choose **Add a length** for each of the others, up to ${MAX_LENGTHS}.
4. If you charge, set the price of each one beside it. Leave a price blank if that length is free.
5. Choose **Save changes**.

Guests see **How long do you need?** before they pick a time. The first length in your list is already chosen for them.

![A booking page where guests choose 30, 45 or 60 minutes before picking a time](guest-times)

## Good to know

- The open times change with the length, since a longer meeting needs a longer gap.
- To go back to one length, remove the others.
- A group event has one length, because everyone comes to the same session.
`,
    },
    {
      name: 'group-events',
      title: 'Let several guests book the same time',
      description: 'For classes, workshops and open sessions.',
      words: 'group event class workshop webinar seats spots capacity places limit attendees many people',
      related: ['make-an-event-type', 'polls', 'charge-for-a-booking'],
      body: `
1. Open the event type, then **Guests**.
2. Tick **Let several guests book the same time**.
3. Set **Most guests at a time**, from 2 to ${MAX_PLACES}.
4. Choose **Save changes**.

Each guest books their own place, on their own. A time stays open until it’s full, then it’s gone from your page.

## What guests see

How many places are left at each time, and never who else is coming. Each of them gets their own emails, and can cancel their own place.

## What you see

One session in **Bookings**, with everyone who’s coming in it. You can cancel the whole session, and everyone hears about it, or cancel one person’s place. A session can’t be moved: cancel it, and guests can book another.

## Or let one guest bring others

If one person books for a few, open **Guests** and tick **Let guests bring others** instead. They can add up to ${MAX_OTHERS} email addresses, and everyone gets the invitation and any changes. Only the guest who booked can move or cancel it.

## If you charge

The price is for each guest, and each of them pays when they book. If you cancel the session, everyone who paid is refunded.

## Good to know

- Group events have one length and are booked right away. You can’t accept each guest first.
- Guests can’t move their place to another time. They cancel it and book again.
- To bring one group of people together at a time that suits them all, use a [meeting poll](/help/polls).
`,
    },
    {
      name: 'accept-bookings',
      title: 'Accept each booking yourself',
      description: 'Guests ask for a time, and nothing is booked until you say yes.',
      words: 'approve approval confirm request pending manual confirmation decline reject requests',
      related: ['find-bookings', 'booking-rules', 'charge-for-a-booking'],
      body: `
1. Open the event type, then **Guests**.
2. Tick **Accept each booking yourself**. If you share it with others, it says **Accept each booking first**.
3. Choose **Save changes**.

Guests now press **Send request** instead of booking right away.

## Answer a request

1. You get an email called “Request:” with the guest’s name. Open it and choose **Accept or decline**. You can also choose **Answer** next to the request on your **Today** page.
2. Choose **Accept**, or **Decline** and add a message if you like.
3. The guest gets an email either way.

![A request on the Today page, with the time, the guest and how long is left to answer](requests)

## How long you have

We hold the time for up to ${ANSWER_DAYS} days, and always let it go before the meeting would start. While we hold it, nobody else can book it. If you don’t answer, the request runs out, the time opens again and we tell the guest.

## If you charge

The guest isn’t charged when they ask. When you accept, we email them a link to pay, and it’s booked once they have. They have up to a day.

## Good to know

- Anyone with the link in that email can answer, so don’t forward it.
- When you [book for a guest](/help/book-for-a-guest) yourself, there’s nothing to accept.
- Group events can’t use this.
`,
    },
    {
      name: 'booking-rules',
      title: 'Notice, how far ahead, gaps and limits',
      description: 'Stop last-minute bookings, leave time between meetings and cap how many you take.',
      words: 'minimum notice lead time buffer booking window limit per day week month maximum scheduling rules advance',
      related: ['weekly-hours', 'no-times-showing', 'make-an-event-type'],
      body: `
1. Open the event type, then **Scheduling rules**.
2. Change what you need, then choose **Save changes**.

![The scheduling rules: minimum notice, booking window, buffers and most bookings](scheduling-rules)

| Setting | What it does | For example |
| **Minimum notice** | How long before the start guests can still book | 4 hours, so nobody books this minute |
| **Booking window** | How far ahead guests can book | 30 days |
| **Buffer before** | Free time needed before each booking | 15 minutes to prepare |
| **Buffer after** | Free time needed after each booking | 10 minutes for notes |
| **Most bookings** | Once you reach it, the rest of that day closes | 3 a day |

New event types start with 4 hours’ notice and 30 days ahead.

## Weekly and monthly limits

With Pro or Team, **Most bookings** can also be for a week or a month. To limit everything you do rather than one event type, open **Availability** and set the limit there.

## How gaps work

Gaps are kept from everything else you have, including events in the calendars we check. A 30-minute call with a 10-minute gap after it needs 40 free minutes. Your guest only sees the 30.

## If something isn’t right

If times have disappeared after a change here, [Why isn’t a time showing?](/help/no-times-showing) goes through the reasons in order.
`,
    },
    {
      name: 'hide-or-turn-off',
      title: 'Hide it, turn it off or archive it',
      description: 'Four ways to stop people finding or booking something.',
      words: 'hide private secret unlisted disable pause deactivate delete remove archive restore event type',
      related: ['make-an-event-type', 'client-links', 'one-off-meetings'],
      body: `
| You want to | Do this | What happens |
| Keep it off your page, but still send the link | Open it, then **Guests**, and untick **Show on your booking page** | Anyone with its own link can book it |
| Stop bookings for now | Choose **More**, then **Turn off** | Its link stops working until you turn it on |
| Tidy it away | Choose **More**, then **Archive** | It’s turned off and moves out of your list |
| Let one person book once | Make a [one-off meeting](/help/one-off-meetings) instead | The link works one time |

Whatever you choose, bookings you already have aren’t affected.

## Turn it on again

Open **Event types** and choose **Turn on** next to it. The free plan has one active event type, so turning on another turns the first one off.

## Bring back an archived one

Archived event types are at the end of the **Event types** page. Choose **Restore** next to it. It comes back turned off.

## Can I delete one?

No, you archive it. Past bookings point to it, and this keeps their details.
`,
    },
    {
      name: 'after-booking',
      title: 'Cancellation policy, and what guests see after booking',
      description: 'Say your rules up front, and choose the page guests land on.',
      words: 'thank you page redirect confirmation page policy terms cancel late fee links after booking',
      needs: 'guestExtras',
      related: ['refunds', 'reminders', 'measure-with-google'],
      body: `
## Write a cancellation policy

1. Open the event type, then **Guests**.
2. Type it in **Cancellation policy**, and choose **Save changes**.

Guests see it before they book, and in their confirmation and reminder emails. It’s your own words: we show it, but don’t enforce it. What you charge and refund is set under **Price**.

## Add links to our confirmation page

1. Open the event type, then **After booking**.
2. Keep **Show our confirmation page**, and choose **Add a link**.
3. Type what it says, like “How to prepare”, and where it goes.
4. Choose **Save changes**.

## Send guests to your own page instead

1. Open **After booking** and choose **Send them to your own page**.
2. Paste the **Web address**, and choose **Save changes**.

They still get our confirmation email. If you accept each booking first, guests who send a request stay on our page, since nothing is booked yet.

> A thank-you page on your own website is also a good place to count bookings from your ads.
`,
    },
    {
      name: 'put-it-on-your-website',
      title: 'Put it on your website',
      description: 'Show your calendar on your own site, or link to it.',
      words: 'embed iframe widget wordpress squarespace wix webflow shopify html code snippet button website',
      related: ['share-your-link', 'measure-with-google', 'your-color'],
      body: `
1. Open **Event types**, then the one you want on your site.
2. Near the bottom, open **Add it to your website**.
3. Choose **Copy code**.
4. In your website builder, add a block for code and paste it in. The block is often called “Embed”, “Custom code” or “HTML”.
5. Publish your page, then book a test meeting on it.

Visitors book without leaving your site.

![The box with the code for your website, and an example of a link with the guest’s details filled in](embed)

## Just link to it

If your builder has no code block, make a button and paste your link as its address. That works everywhere.

## Good to know

- If you change the event type’s link, copy the code again.
- The calendar is as wide as the space you give it, and works on phones.
- To make it taller or shorter, change \`height:700px\` in the code.
- Payment opens in a new tab, because card pages can’t be shown inside another site.
- Your color is used if you’ve [set one](/help/your-color).

## If something isn’t right

### You see the code instead of the calendar

It was pasted as text. Delete it, add a code or HTML block, and paste it there.

### The space is blank

Check that the event type is on. Some website builders only show code blocks on the published page, not while you’re editing.
`,
    },
  ],
}
