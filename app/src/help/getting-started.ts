import { planRows } from '@/lib/billing/plans'
import { price, table, zoomOpen } from './facts'
import type { Section } from './guides'

const everyone = planRows({ personal: true, zoom: zoomOpen })
const teamOnly = planRows({ personal: false, zoom: zoomOpen }).filter((r) => !everyone.some((e) => e.feature === r.feature))

export const gettingStarted: Section = {
  id: 'getting-started',
  title: 'Getting started',
  general: true,
  about: 'What schedulefa.st does, and how to be ready for your first booking in a few minutes.',
  guides: [
    {
      name: 'how-it-works',
      title: 'How schedulefa.st works',
      description: 'From your link to the meeting itself, in five steps.',
      words: 'overview tour introduction explain what is demo basics booking link scheduling',
      related: ['set-up', 'plans', 'which-way-to-book'],
      body: `
schedulefa.st gives you a link. Whoever opens it sees the times you’re free, picks one, and the meeting is booked. Nobody has to email back and forth, and your guests don’t need an account.

## 1. You say what people can book

Each thing people can book is an **event type**: a 15-minute call, an hour of coaching, a workshop for twelve. You choose how long it takes, where you meet, what to ask and what it costs, if anything. Each one has its own link.

![The Event types page, listing an intro call, a project meeting, a site visit and a workshop, each with a button to copy its link](event-types)

## 2. You say when you’re free

Set the hours you take bookings each week, and any days off. If you connect Google Calendar, times when you’re busy there are left out too.

## 3. Your guest picks a time

You send your link, or put it on your website. Your guest sees your open times on their own clock, picks one, and types their name and email.

![A guest’s view of a project meeting: the details on the left, a month to choose a day from, and that day’s open times](guest-times)

## 4. Everything is arranged

You both get an email with the details, and it goes on your calendar if you’ve connected one. A Google Meet link can be made for each booking. If you charge, your guest pays by card before the booking is final, and the money goes to your own Stripe account.

## 5. You meet

Your **Today** page shows who’s coming and what they told you. If plans change, either of you can move or cancel the booking, and the other one hears about it.

![The Today page, with the day’s bookings in order](today)

## More than one-to-one

The same link can do more as you need it:

- Several guests at once, for a class or a workshop.
- A team, where each booking goes to whoever’s free.
- A poll, to find a time that suits several people.
- Packages of sessions, invoices and payment links.

[Which way to book should I use?](/help/which-way-to-book) compares them. Most people start with one event type on the free plan.
`,
    },
    {
      name: 'set-up',
      title: 'Set up your account',
      description: 'Sign up, get your link and be ready for your first booking.',
      words: 'sign up register create account first event type onboarding start begin new',
      related: ['share-your-link', 'weekly-hours', 'google-calendar', 'make-an-event-type'],
      body: `
1. Go to [Create your account](/sign-up). Type your name, email and a password, then choose **Create account**. You can also use **Continue with Google**.
2. If you typed an email, open the message we send you and confirm it. Nothing after a few minutes? Look in your spam folder.
3. Check three things: **Your name**, **Your link** and **Your time zone**. Then choose **Create my link**.
4. Your link is live. Choose **Copy link** and send it to someone, or keep going to set up a little more.

You start with one event type, **30-minute meeting**, and people can book it on weekdays from 9 to 5. Change any of that before you share it.

## Worth doing next

Your **Today** page has a short list under **Finish setting up**. In order of how much each one helps:

1. [Check your weekly hours](/help/weekly-hours), so nobody books a time that doesn’t suit you.
2. [Change your event type](/help/make-an-event-type): its name, how long it takes and where you meet.
3. [Connect Google Calendar](/help/google-calendar), so nobody can book you when you’re busy, and each booking can have a Google Meet link.
4. [Add your photo and a line about you](/help/your-profile), so guests know they’re in the right place.

> Until you connect Google Calendar or change where you meet, the first event type says you’ll email your guest a meeting link yourself.

## Try it yourself

Open your own link in a private window and book a time, with a second email address if you have one. You’ll see what your guests see, and get the emails they get. Then cancel it from **Bookings**.

## If something isn’t right

### Your link is taken

Links are first come, first served. Try your full name, your business’s name, or add what you do, like \`alex-rivera-coaching\`. You can change it later.

### You were invited to a team

Open the link in your invitation, or sign up with the address it was sent to. You join that business, and don’t need to set up one of your own.
`,
    },
    {
      name: 'share-your-link',
      title: 'Share your link',
      description: 'The links you have, which one to send, and where to put them.',
      words: 'copy link url send email signature instagram bio prefill fill in name booking page address',
      related: ['put-it-on-your-website', 'times-in-an-email', 'hide-or-turn-off'],
      body: `
1. Open **Today**. Your link is under **Your link**.
2. Choose **Copy link**, then paste it wherever you’d like people to find it.
3. To send people straight to one thing, copy its own link instead: open **Event types** and choose **Copy link** next to it.

![The Your link box on the Today page, with buttons to copy the link or open the page](your-link)

## Which link to send

| Link | What people see | Good for |
| Your own link | Everything they can book with you | Your website, a social profile, an email signature |
| One event type’s link | The times for that one thing | A message about something in particular |
| A link for one client or one meeting | Something made just for them | [Client links](/help/client-links) and [one-off meetings](/help/one-off-meetings) |

## Places people put it

- An email signature: “Book a time with me”, linked.
- The end of a message: “Here’s my calendar if that’s easier.”
- Your profile on a social network, or a printed card.
- Your website, as a link or as [the calendar itself](/help/put-it-on-your-website).

## Fill in your guest’s details for them

If you already know who’s booking, add their name and email to the end of an event type’s link, and the form is filled in when they open it. They can still change both.

\`?name=Ada+Moss&email=ada@example.com\`

The event type’s page has an example with its own link, under **Fill in the guest’s details**.

## Change your link

Personal accounts change it in **Settings → Booking page**, and businesses in **Settings → Business**. Your old link keeps working and goes to the new one.

## If something isn’t right

### The link says it can’t be booked

The event type may be off. Open **Event types** and look for **Off, so guests can’t book it**, then choose **Turn on**.

### Guests don’t see any times

Read [Why isn’t a time showing?](/help/no-times-showing)
`,
    },
    {
      name: 'plans',
      title: 'Free, Pro and Team',
      description: 'What’s in each plan, what they cost, and which one you need.',
      words: 'pricing price cost pay lifetime once upgrade subscription compare difference trial',
      related: ['buy-a-plan', 'start-a-team', 'fees'],
      body: `
| Plan | What it costs | Who it’s for |
| Free | Nothing | Anyone who needs one event type |
| Pro | ${price.pro}, once | One person with more than one kind of meeting |
| Team | ${price.first} for the first person and ${price.extra} for each one after, once | A business where several people take bookings |

Pro and Team are paid for one time. They aren’t subscriptions, so there’s nothing to renew or cancel. Prices are in US dollars, before any sales tax.

## Which one you need

- Stay on Free if you share one kind of meeting. It has no time limit.
- Get Pro when you want a second event type, reminders, packages, or your own color instead of ours.
- Get Team when you want to add another person. Everything in Pro is in Team.

## What’s in each

${table(['', 'Free', 'Pro and Team'], everyone.map((r) => [r.feature, r.free, r.paid]))}

## Only in Team

${table(['', 'Team'], teamOnly.map((r) => [r.feature, r.paid]))}

## If you change your mind

You can have your money back within 14 days of paying. [Buy Pro or Team](/help/buy-a-plan) says how, and what happens to what you’ve set up.
`,
    },
    {
      name: 'switching',
      title: 'Move from another scheduler',
      description: 'Set up here first, then change your links over, without missing a booking.',
      words: 'switch migrate import transfer calendly acuity savvycal cal.com move over alternative',
      related: ['make-an-event-type', 'google-calendar', 'put-it-on-your-website'],
      body: `
There’s no automatic import, so you set things up by hand. With a few event types it takes about as long as reading them out.

1. [Create your account](/help/set-up) and choose your link.
2. [Connect Google Calendar](/help/google-calendar). If your old scheduler puts its bookings on the same calendar, those times are taken here too, so nobody can be booked twice while you use both.
3. Copy your weekly hours into **Availability**, and any days off.
4. Make each event type again. Open the old one beside it and copy its name, length, description and questions.
5. Book a time with yourself to check it.
6. Change your links over: your website, email signature and profiles.
7. Turn the old event types off once nobody uses them.

## What to do about bookings you already have

Leave them where they are. Your guests have links from your old scheduler for moving or cancelling, and those keep working while that account is open. If they’re on your Google Calendar, they block the same times here.

## What things are called

| Elsewhere | Here |
| Invitee, attendee | Guest |
| Event type, meeting type, link | Event type |
| Buffer time | Buffer before and Buffer after |
| Scheduling notice | Minimum notice |
| Date range, scheduling window | Booking window |
| Round robin | Whoever’s free |
| Collective | Several people together |
| Workflows, notifications | Automatic emails and reminders |
| Single-use link | One-off meeting |

## Before you close the old account

Download your past bookings from it, if it lets you, since they don’t come across. Wait until the last booking you took there has happened.
`,
    },
  ],
}
