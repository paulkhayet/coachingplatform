import { MAX_EMAIL_TIMES } from '@/lib/booking/email-times'
import { MAX_OPEN_TIMES } from '@/lib/booking/open-times'
import { MAX_POLL_TIMES, MAX_VOTERS } from '@/lib/booking/poll-votes'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import type { Section } from './guides'

export const otherWays: Section = {
  id: 'other-ways',
  title: 'Other ways to book',
  about: 'For one client, one meeting, or a group that has to agree on a time.',
  guides: [
    {
      name: 'which-way-to-book',
      title: 'Which way to book should I use?',
      description: 'Event types, one-off meetings, polls, client links and more, side by side.',
      words: 'compare difference choose best option when to use overview types of link',
      general: true,
      related: ['make-an-event-type', 'one-off-meetings', 'polls', 'client-links', 'packages'],
      body: `
| You want to | Use | Who can book |
| Let anyone book you, again and again | An [event type](/help/make-an-event-type) | Anyone with the link |
| Set up one particular meeting | A [one-off meeting](/help/one-off-meetings) | The first person to use the link |
| Find a time that suits several people | A [meeting poll](/help/polls) | You book it, once they’ve answered |
| Offer a few times in a message | [Times in an email](/help/times-in-an-email) | Whoever clicks one first |
| Give a client a set number of sessions | A [client link](/help/client-links) | That client |
| Sell several sessions for one price | A [package](/help/packages) | Anyone who buys it |
| Let several guests come at the same time | A [group event](/help/group-events) | Anyone, until it’s full |
| Put it in yourself | [Book for a guest](/help/book-for-a-guest) | You |

If you’re not sure, start with an event type. It covers most meetings, and it’s on every plan. One-off meetings, polls, times in an email, client links and packages are part of Pro and Team.

## A few examples

- **A coach** signs a client for eight sessions. A client link lets them book exactly eight, whenever they like.
- **A recruiter** offers a second interview. A one-off meeting has three times, and closes once one is taken.
- **A board** has five members with full calendars. A poll shows which evening most of them can make.
- **A consultant** writes to a lead. Three times in the email are quicker to answer than a link.
`,
    },
    {
      name: 'one-off-meetings',
      title: 'One-off meetings',
      description: 'A link for a single meeting, gone once it’s booked.',
      words: 'single use link one time disposable link interview private ad hoc once',
      needs: 'oneOffs',
      related: ['times-in-an-email', 'client-links', 'which-way-to-book'],
      body: `
1. Open **Event types**, then **One-off**.
2. Choose **New one-off**.
3. Give it a name and a length, and say where you’ll meet. To save time, copy the settings of an event type under **Start from**.
4. Under **When**, pick the times to offer, or let them choose from your usual hours.
5. Choose **Create link**, then copy it and send it.

The first person to book it gets it. After that, the link can’t be used again.

![Picking the times to offer for a one-off meeting](one-off)

## Which times to offer

- **At times you pick**: up to ${MAX_OPEN_TIMES} stretches of time, in or out of your usual hours. Times you’re busy are still left out.
- **Whenever the host is usually free**: like an event type, but only once.

## Good to know

- If they cancel, the link opens again, so they can choose another time.
- It never shows on your booking page.
- To stop it before anyone books, choose **More**, then **Turn off**.
- Booked ones stay in the list, folded at the bottom.
`,
    },
    {
      name: 'polls',
      title: 'Meeting polls',
      description: 'Ask several people which times they can make, then book the best one.',
      words: 'poll doodle vote survey group meeting find a time availability several people committee when2meet',
      needs: 'polls',
      related: ['answer-a-poll', 'group-events', 'which-way-to-book'],
      body: `
1. Open **Event types**, then **Polls**.
2. Choose **New poll**. Give it a name and a length, and say where you’ll meet.
3. Under **Times to choose from**, pick a day, then every time you could do. You can offer up to ${MAX_POLL_TIMES}.
4. Choose **Create poll**, then copy the link and send it to everyone.
5. We email you each time someone answers.

![A poll’s answers, with how many people can make each time and the best one marked](poll-results)

## Book the time

1. Open the poll. The time that suits most people is marked **Best**.
2. Choose **Book** next to the time you want.
3. Check who’s coming. Everyone who can make it is ticked already.
4. Confirm it. Everyone you ticked is emailed the details.

Nobody else is told, so let them know yourself if you’re meeting without them.

## What people see

The times on their own clock, and how many others can make each one. They don’t see names, and they don’t need an account. [Answer a poll](/help/answer-a-poll) is a guide you can send them.

## Good to know

- Offering a time doesn’t hold it. If it’s taken by another booking, it says **Not free now**.
- Up to ${MAX_VOTERS} people can answer one poll.
- You can change the times after people have answered. Answers for a time you take out are dropped, and people aren’t told about ones you add.
- When you delete a poll, its answers go too. A meeting you’ve booked from it stays.
`,
    },
    {
      name: 'times-in-an-email',
      title: 'Times in an email',
      description: 'Paste a few open times into a message. Each one is a link that books it.',
      words: 'paste availability email gmail suggest times share open slots message linkedin whatsapp',
      needs: 'emailTimes',
      related: ['one-off-meetings', 'share-your-link', 'which-way-to-book'],
      body: `
1. Open **Event types**. Next to the one you want, choose **More**, then **Times for an email**.
2. Choose a day, then the times you want to offer. You can pick up to ${MAX_EMAIL_TIMES}.
3. Choose **Copy**.
4. Paste it into your email and send it.

Your reader clicks the time that suits them, types their name and email, and it’s booked.

![What you’ll paste: three times on one day, each one a link, and a link to every open time](times-in-an-email)

## Good to know

- **Check the time zone.** The times are written in the one you choose on that page. Pick your reader’s if you know it. When they click, they see it on their own clock.
- **Times aren’t held.** Someone else can still book one. Whoever clicks a time that’s gone is shown what’s still open.
- **It works anywhere you can paste a link.** In apps that only take plain text, each time has its address next to it.

## If the meeting should only happen once

Make a [one-off meeting](/help/one-off-meetings) and use **Times for an email** from there. When one time is booked, the others stop working too.
`,
    },
    {
      name: 'client-links',
      title: 'Client links',
      description: 'A private link for one client, good for the number of sessions you’ve agreed.',
      words: 'client private link package sessions coaching retainer series 8 sessions prepaid recurring block',
      needs: 'clientLinks',
      related: ['packages', 'one-off-meetings', 'contacts'],
      body: `
1. Open **Event types**, then **Client links**.
2. Choose **New client link**.
3. Type the **Client’s name** and **Client’s email**.
4. Say **How many sessions** they can book, up to ${MAX_SESSIONS}, or tick **No limit**. Add a **Last day** if there is one.
5. Say what it is, how long and where. To save time, copy an event type or another client’s link under **Start from**.
6. Choose **Create link**. If **Email it to them** is ticked, they get it straight away.

Your client opens the link, sees how many sessions they have left, and picks their times. We already know who they are, so there’s nothing to type.

![The Client links page, with two clients and how many sessions each has booked](client-links)

## Paying for it

Leave **Price for each session** blank if they’ve paid you already. Set one, and they pay each time they book. To be paid for all of it at once, sell a [package](/help/packages) instead.

## When a session is cancelled

It goes back to them, so they can book it again. If a late cancellation or a no-show should count, open the link and lower the number.

Moving a session doesn’t use one up.

## Good to know

- Each link has its own settings. Changing an event type later doesn’t change the links you copied from it.
- They can book as many as they like at once, up to 60 days ahead.
- Lost the email? Choose **More**, then **Email it again**.
- To stop new bookings, choose **More**, then **Turn off**. Sessions they’ve already booked stay on.
- Anyone with the link can book with it, so ask them not to share it.
`,
    },
  ],
}
