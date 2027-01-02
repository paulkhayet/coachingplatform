import { TEAM } from '@/lib/billing/plans'
import { MAX_QUESTIONS } from '@/lib/booking/questions'
import { formatCents } from '@/lib/booking/policy'
import { price } from './facts'
import type { Section } from './guides'

export const teams: Section = {
  id: 'teams',
  title: 'Teams',
  about: 'Bring people in, share event types, and send guests to the right person.',
  guides: [
    {
      name: 'start-a-team',
      title: 'Start a team',
      description: 'Make a new business, or turn your own account into a team’s.',
      words: 'business account company upgrade to team create organization agency convert personal switch accounts',
      general: true,
      related: ['invite-people', 'plans', 'share-an-event-type', 'roles'],
      body: `
A team has one booking page with everyone’s event types, its own name and logo, and bookings that go to whoever’s free. There are two ways to start.

## Turn your own account into a team

Best if you’ve already shared your link. It keeps your link, event types, bookings and Stripe account.

1. Open **Settings → Plan**.
2. Under **Working with other people?**, choose the button to upgrade.
3. Type your **Team name**, and choose the **Team size**, counting you.
4. Pay by card on Stripe’s page.

Guests now see the team’s name instead of yours. Add a logo in **Settings → Business**, then [invite people](/help/invite-people).

> This can’t be undone. A team account can’t go back to being a personal one.

## Make a new business

Best if you want to keep your own page as well.

1. Open the menu with your name at the top of the app.
2. Choose **Create another business**, and give it a name and a link.
3. To add people, open **Settings → Plan** and choose Team.

You can move between your accounts from that same menu. Your weekly hours and calendars are shared between them, so you’re never booked twice at once.

## New to schedulefa.st

Choose Team under our [pricing](/#pricing), and how many people it’s for. Create your account, name your business, and pay by card on Stripe’s page.

## What it costs

${price.first} once for the first person, and ${price.extra} once for each one after. So a team of five is ${formatCents(TEAM.first.cents + 4 * TEAM.extra.cents)}. It isn’t a subscription. If you already have Pro, it counts as the first person when you turn that account into a team.
`,
    },
    {
      name: 'invite-people',
      title: 'Invite people, and add seats',
      description: 'Bring someone onto your team, or take them off it.',
      words: 'add member invite colleague seats license remove leave employee staff join resend invitation expired',
      needs: 'team',
      related: ['roles', 'start-a-team', 'share-an-event-type'],
      body: `
Only the owner can invite and remove people.

1. Open **Team**. On a phone, it’s under **More**.
2. Type their **Email**, and choose a [role](/help/roles). For an administrator who hosts meetings, tick **Also takes calls**.
3. Choose **Send invitation**.

They get an email with a link. If they already use schedulefa.st, they keep one account for everything. The link works once, for that email address only, and lasts 14 days. You can also copy it and send it yourself.

![The Team page, with three people and one open invitation](team)

## What they need to do

Their name shows what’s left, under **Still to do**:

- Set their hours, so guests can only book them when they work
- Connect a calendar, so they aren’t booked while they’re busy

## Seats

Each person takes one seat, and so does an open invitation. Guests never need one.

- To add seats, open **Settings → Plan**. Each one is ${price.extra}, once.
- When someone leaves, their seat is free for the next person.

## If an invitation doesn’t arrive

Ask them to look in spam. Then choose **Send new link** next to their name. The old link stops working.

## Take someone off the team

1. On the Team page, choose **Remove** next to their name.
2. Choose what happens to their upcoming bookings: give them to whoever’s free, give them to one person, or cancel them.

Guests are told. If nobody you choose is free at that time, the booking is cancelled, and refunded if it was paid. Event types only they host are turned off.
`,
    },
    {
      name: 'roles',
      title: 'Who can do what',
      description: 'Owners, administrators, group administrators and members.',
      words: 'permissions role admin administrator owner member access rights transfer ownership manager',
      needs: 'team',
      related: ['invite-people', 'groups', 'templates'],
      body: `
| | Member | Administrator | Owner |
| Take bookings | Yes | Yes | Yes |
| Make and change their own event types | Yes | Yes | Yes |
| Change everyone’s event types | No | Yes | Yes |
| Move and cancel bookings | Their own | Everyone’s | Everyone’s |
| See contacts and notes | Yes | Yes | Yes |
| See analytics | Their own | Everyone’s | Everyone’s |
| Groups, templates and routing forms | No | Yes | Yes |
| Packages, payment links and invoices | No | Yes | Yes |
| Connect other software | No | Yes | Yes |
| Business name, link, logo and color | No | No | Yes |
| Connect Stripe | No | No | Yes |
| Invite and remove people | No | No | Yes |
| Plan and seats | No | No | Yes |

## Someone who runs one group

A **Group administrator** is a member who also runs a group: its people, its page and its event types. They can’t invite anyone, or change anything outside it. Choose them [in the group](/help/groups).

## Change someone’s role

1. Open **Team**.
2. Choose **Change role** next to their name.
3. Pick the new one, then **Save**.

## Let members share event types

By default, members can add colleagues as hosts of their own event types. Those bookings go on the colleagues’ calendars too. To leave that to administrators, the owner can untick **Members can set up event types with their colleagues** on the Team page.

## Let someone into one event type

Open the event type and find **Who else has access**. Add a colleague, and choose **Can change**, or **Can see** if they should only see its bookings in Analytics.

## Give the business to someone else

Choose **Change role** next to their name, then **Owner**. They look after the plan, settings and team from then on, and you become an administrator. Only they can change that back. Payments keep going to the Stripe account that’s connected.
`,
    },
    {
      name: 'share-an-event-type',
      title: 'Event types with several hosts',
      description: 'Send guests to whoever’s free, let them choose, or meet them together.',
      words: 'round robin collective shared team event type hosts rotate distribute leads priority whoever is free panel interview pooled availability',
      needs: 'team',
      related: ['groups', 'templates', 'routing-forms', 'weekly-hours'],
      body: `
Open the event type and look for **Who hosts?** at the top.

| Choose | Guests see | Who gets the booking |
| **One person** | That person’s free times | That person |
| **Whoever’s free** | Every time at least one of you is free | One of you, shared out evenly |
| **Several people together** | Only times that suit everyone | All of you |

Then tick the people. Only people who [take bookings](/help/invite-people) are listed.

![Choosing who hosts an event type, with several people who take turns](hosts)

## Let guests choose

With **Whoever’s free**, tick **Let guests choose who they meet**. Guests see everyone’s name and photo, and can pick someone or take whoever’s free.

## Send more bookings to some people

With **Whoever’s free**, choose **Settings** next to a person and set their **Priority**. Bookings go to the highest one who’s free. People with the same priority get an even share.

## Give someone different hours or a different place

It’s in those same **Settings**. Someone can take these bookings only on Tuesdays, or use their own video link, without changing anything else of theirs.

## Mix the two

With **Several people together**, each person is **Always there** or **Takes turns**. For an interview, the manager can always be there, while two engineers take turns.

## Good to know

- Each host’s own hours, days off and calendars count. If one hasn’t set their hours, they can’t be booked.
- A booking stays with its host when a guest moves it. You can [hand it to someone else](/help/find-bookings).
- If no times show, see [Why isn’t a time showing?](/help/no-times-showing)
`,
    },
    {
      name: 'groups',
      title: 'Groups',
      description: 'Sort people into sales, support or offices, each with its own page.',
      words: 'department division office location team page sub-team group administrator',
      needs: 'team',
      related: ['roles', 'share-an-event-type', 'analytics'],
      body: `
1. Open **Team**, then choose **New group**.
2. Give it a **Name** and a **Link**. Guests see what you write in **About**.
3. Tick the **People** in it. Someone can be in several groups.
4. Tick the **Event types** to show on its page.
5. Choose **Create group**.

The group has its own page, at your booking link with the group’s link after it. Your main page lists it too.

![A group’s page as guests see it, with its event types](group-page)

## Let someone run it

Next to a person, tick **Group administrator**. They can change this group’s people, page and event types, and nothing else in the business.

## What else groups do

- In [Analytics](/help/analytics), see how one group is doing.
- Give a [template](/help/templates) to a group, and whoever joins it later gets a copy too.

## Delete a group

Its page stops working. Its people and event types stay as they are.
`,
    },
    {
      name: 'templates',
      title: 'Templates',
      description: 'Set up an event type once, and give everyone their own copy.',
      words: 'managed event types template standard copy lock settings consistent same for everyone',
      needs: 'team',
      related: ['share-an-event-type', 'groups', 'roles'],
      body: `
Use a template when everyone needs the same kind of meeting, but each with their own link. If guests can meet any of you, [share one event type](/help/share-an-event-type) instead.

1. Open **Event types**, then **Templates**.
2. Choose **New template**, and set it up like any event type.
3. Under **Who gets it**, choose everyone, some groups, or some people.
4. Under **What stays the same for everyone**, tick what they can’t change.
5. Choose **Create**.

Each person has their own copy, with their own link, straight away.

![Choosing who gets a template, and what stays the same for everyone](template)

## Change it later

Change something that stays the same, and it changes in every copy as soon as you save. Everything else is only a starting point. Each person’s own changes stay.

## When people come and go

Someone who joins the team, or a group that has the template, gets a copy too. If you stop giving it to someone, they keep their copy, and can change all of it.

## Delete a template

People keep their event types and links, and can change all of it from then on.
`,
    },
    {
      name: 'routing-forms',
      title: 'Routing forms',
      description: 'Ask a few questions first, then send each guest to the right place.',
      words: 'qualify leads routing form questions rules triage intake survey redirect assign lead qualification results',
      needs: 'team',
      related: ['share-an-event-type', 'groups', 'questions-for-guests'],
      body: `
1. Open **Event types**, then **Routing forms**.
2. Choose **New form**. Give it a **Name** and a **Link**.
3. Add your **Questions**, up to ${MAX_QUESTIONS}. Two or three is best.
4. Under **Where guests go**, choose **Add a rule**. Say which answer it looks for, and where to send people who give it.
5. Choose where everyone else goes.
6. Choose **Create form**, then share its link or add it to your website.

![Two rules that send guests to different event types, depending on their answer](routing-rules)

## Where you can send people

- **An event type**, to pick a time
- **One person** who hosts it, so they only see that person’s times
- **A message**, if you can’t help
- **A web page**, like your pricing or a help page

## How rules work

They’re checked from top to bottom, and the first one that fits is used. So put the most particular one first. The arrows next to a rule move it.

A rule can look at several answers: **all of these are true** or **any of these is true**.

## What guests see

Your questions, then the times to pick from. If you ask for their name and email first, they don’t type them again to book. Their answers come with the booking, so nobody has to ask twice.

## See how it’s doing

Open the form, then **Results**. It shows how many people started, finished and booked, where each answer sent them, and the latest answers. **Download** gives you all of it for a spreadsheet.

To check it yourself, choose **Try it**. Your own tries aren’t counted while you’re signed in.
`,
    },
  ],
}
