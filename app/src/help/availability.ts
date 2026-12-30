import { MAX_ACCOUNTS } from '@/lib/calendars/accounts'
import type { Section } from './guides'

export const availability: Section = {
  id: 'availability',
  title: 'Availability and calendars',
  about: 'When people can book you, and the calendars and video calls that go with it.',
  guides: [
    {
      name: 'weekly-hours',
      title: 'Set your weekly hours',
      description: 'The days and times people can book you each week.',
      words: 'schedule working hours business hours opening weekday weekend lunch break availability recurring',
      related: ['days-off', 'time-zones', 'booking-rules', 'google-calendar'],
      body: `
1. Open **Availability**.
2. Under **Weekly hours**, untick any day you don’t take bookings. If you’re part of a business too, it’s called **Default hours**.
3. Set when each day starts and ends.
4. For a break, like lunch, press the plus sign on that day to add more hours. Set the first part to end when the break starts, and the second to start when it’s over.
5. Check **Your time zone**, then choose **Save hours**.

![Weekly hours, with a morning and an afternoon each day and the weekend off](weekly-hours)

You start with weekdays from 9 to 5. **Next 7 days** at the bottom of the page shows when guests can really book you, after bookings, days off and your calendar.

## Which times guests see

Times start at the beginning of each stretch of hours and then come every 30 minutes, or more often for shorter meetings. If you open at 9:00, a one-hour meeting can start at 9:00, 9:30, 10:00 and so on. The last one ends when your hours do.

## Different hours for one event type

1. Open the event type, then **Hours**.
2. Choose **Set hours just for this event type**, and set them.
3. Choose **Save changes**.

Those replace your weekly hours for that event type. Your days off and calendar still count.

## If you take bookings in more than one place

With a business as well as your own account, or in several businesses, you have **Default hours** that count everywhere. To keep different hours in one of them, switch to it from the menu, open **Availability** and choose **Set different hours**.

A business can also have opening hours. Then you can only be booked while it’s open and you’re working.

## Limit how much you take on

**Booking limits**, further down the page, sets the most bookings you’ll take in a day, week or month, across everything you do. It’s part of Pro and Team. For one event type, use its [scheduling rules](/help/booking-rules).
`,
    },
    {
      name: 'days-off',
      title: 'Take days off, or change one day’s hours',
      description: 'Block a vacation, or open up for one evening.',
      words: 'vacation holiday time off away out of office block unavailable override special hours one date closed',
      related: ['weekly-hours', 'google-calendar', 'no-times-showing'],
      body: `
## Take time off

1. Open **Availability** and find **Time off**.
2. Choose **Add time off**.
3. Set **From** and **Until**. Add a **Note** if you like. Only you see it.
4. Choose **Add time off** again to save.

Nobody can book you then, whatever your hours say. It works for a two-week vacation or an hour at the dentist.

![Time off for a family holiday and a dentist appointment, and different hours on one date](days-off)

## Change one day’s hours

1. Under **Hours for one date**, press **Choose a date** and pick the day. Your usual hours for it are filled in.
2. Change them, then choose **Save this date**.

Use it to open one Saturday, stay late or finish early. Those hours replace your usual ones on that date only.

## Good to know

- Bookings you already have aren’t cancelled. Look in **Bookings** for any on those days, then [move or cancel them](/help/find-bookings).
- National holidays aren’t taken off by themselves. Add the ones you keep.
- If your day off is in your Google Calendar and marked as busy, it already blocks bookings.
`,
    },
    {
      name: 'time-zones',
      title: 'Time zones and clock changes',
      description: 'Why you and your guest see different times, and why both are right.',
      words: 'timezone daylight saving dst clocks travel abroad utc gmt eastern pacific wrong time hour off',
      related: ['weekly-hours', 'book-a-time'],
      body: `
You set your hours on your own clock, and guests see them on theirs. If you’re in New York and open at 9 AM, someone in Los Angeles sees 6 AM. It’s the same moment.

## Your time zone

1. Open **Availability**.
2. Choose **Your time zone** under your weekly hours.
3. Choose **Save hours**.

If you move or work somewhere else for a while, change it there. Your hours stay the same on the clock: 9 to 5 where you are.

## Your guest’s time zone

It comes from their device, and they can choose another one on the booking page. Their emails use it too. A booking shows their time under yours when the two are different.

## When the clocks change

Your hours stay the same when the clocks change. If you open at 9 AM, that’s 9 AM before and after. Meetings already booked keep the time you both agreed, even when the two of you change clocks on different dates.

## If something isn’t right

### Everything is off by a few hours

Check **Your time zone** in **Availability**. If that’s right, check the time zone in Google Calendar’s own settings.
`,
    },
    {
      name: 'google-calendar',
      title: 'Connect Google Calendar',
      description: 'Keep bookings off your busy times, and put each one on your calendar.',
      words: 'gcal sync google meet connect calendar account permissions several accounts disconnect busy conflict integration',
      related: ['double-bookings', 'where-you-meet', 'no-times-showing'],
      body: `
1. Open **Settings → Integrations**.
2. Under **Google Calendar**, choose **Connect Google Calendar**.
3. Choose your Google account.
4. On Google’s screen, tick all three calendar permissions, then continue.

You come back to schedulefa.st, and it says **Connected**. From now on:

- When you’re busy on that calendar, guests can’t book you.
- Each booking is added to your calendar, and moved or removed when it changes.
- Event types can use [Google Meet](/help/where-you-meet), with a link for every booking.

## Choose which calendars count

If you have several calendars in that account, tick the ones to check under **Check these calendars for conflicts**. Then choose where bookings go under **Add bookings to (default)**, and **Save calendar settings**.

## Connect more than one account

Choose **Connect another Google account**, and pick the other one. You can connect up to ${MAX_ACCOUNTS}. You’re busy when any ticked calendar says so, so a work event also blocks your own bookings.

## What we can see

Only when you’re busy, never what your events are called, who’s coming or what they say. We only ever change events we made. The [Privacy Policy](/privacy) says more.

## Disconnect it

1. Open **Settings → Integrations**.
2. Choose **Disconnect** under Google Calendar.

Our access ends straight away. Events already on your calendar stay there, and guests keep the Google Meet links they have. New bookings no longer check that calendar.

## If something isn’t right

### An event in my calendar doesn’t block bookings

- Open it in Google Calendar and check that it says Busy, not Free. All-day events are often Free unless you change them.
- Check that its calendar is ticked in **Settings → Integrations**.
- Wait a minute. We may remember your busy times for that long, but we always check again as someone books.

### It says “Needs reconnecting”

Google has stopped our access. That happens if it’s removed in your Google account, for example. Choose **Reconnect Google Calendar**. Until you do, guests can’t see your times, since we can’t tell when you’re free.

### It didn’t connect

You may have missed a permission. Connect again, and tick all three calendar permissions on Google’s screen.
`,
    },
    {
      name: 'zoom',
      title: 'Zoom',
      description: 'Give each booking its own Zoom link, and remove Zoom again.',
      words: 'zoom video call meeting link connect disconnect remove waiting room reconnect',
      needs: 'zoom',
      own: true,
      body: `
Connect Zoom in **Settings → Integrations**, then set an event type’s **Where** to **Zoom**. Each booking gets its own Zoom meeting.
`,
    },
    {
      name: 'double-bookings',
      title: 'How double bookings are prevented',
      description: 'What we check, and when, so two people never get the same time.',
      words: 'conflict overlap clash twice same time double booked calendar check',
      related: ['google-calendar', 'booking-rules', 'no-times-showing'],
      body: `
Two people can’t book the same time with you. We check three times:

1. When a guest opens your page, they only see times you’re free.
2. When they press the button, we check everything again.
3. As the booking is saved, our database refuses it if it would overlap another one.

If someone else was faster, the second guest is told the time was just taken, and picks another.

## What counts as busy

- Bookings on every event type, in every account and business you’re part of
- Requests waiting for your answer, and times held while a guest pays
- Your time off
- Events marked busy in the calendars you’ve connected
- The gaps you’ve set before and after meetings

## What can still overlap

- A meeting you add to your own calendar on top of a booking. We can’t stop that, but new guests won’t be offered the time.
- A calendar you haven’t connected. We can’t see it, so add time off instead.

> Group events are meant to be shared. Several guests can book the same time, up to the number of places you set.
`,
    },
    {
      name: 'no-times-showing',
      title: 'Why isn’t a time showing?',
      description: 'Every reason a time can be missing, in the order to check them.',
      words: 'no availability missing times not available empty calendar blank cannot book unavailable slots fully booked troubleshoot',
      related: ['weekly-hours', 'google-calendar', 'booking-rules', 'double-bookings'],
      body: `
Start with **Next 7 days** at the bottom of **Availability**. It shows when you’re free after your hours, days off, bookings and calendar.

## If the time isn’t there either

It’s about you, not the event type:

1. Your hours: is the day ticked, and does the time fall inside it? Check **Weekly hours**, or **Default hours** if you’re part of a business.
2. That date: look for it under **Hours for one date** and **Time off**.
3. Another booking: look in **Bookings**. Requests waiting for your answer hold their time too.
4. Your calendar: an event marked busy blocks the time, even if you forgot about it. Check every calendar that’s ticked in **Settings → Integrations**.
5. The business’s opening hours, if you’re on a team: you can only be booked while it’s open.

## If you’re free then, but guests can’t see it

It’s about the event type. Open it and check **Scheduling rules**:

1. **Minimum notice.** With 4 hours’ notice, nobody can book the next 4 hours.
2. **Booking window.** With 30 days, nothing further ahead shows.
3. Length and buffers: the whole meeting has to fit, with its gaps. A 60-minute meeting doesn’t fit in a free 45 minutes.
4. **Most bookings.** Once you reach the limit, the rest of that day, week or month closes. Check **Booking limits** in **Availability** too.
5. The event type’s own **Hours**, if it has any.

## If there are no times at all

- The event type may be off. Look for **Turn on** next to it in **Event types**.
- Google Calendar may need reconnecting. Look in **Settings → Integrations**.
- If it costs money, Stripe has to be connected and ready.
- If several people host it together, guests only see times that work for all of them.

## If the time looks wrong rather than missing

Your guest sees times on their own clock. Read [Time zones and clock changes](/help/time-zones).
`,
    },
  ],
}
