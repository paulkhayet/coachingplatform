import { MAX_TEAM_SEATS } from '@/lib/billing/plans'
import { price } from './facts'
import type { Section } from './guides'

export const account: Section = {
  id: 'account',
  title: 'Analytics, account and plan',
  about: 'See how your pages are doing, and look after your account.',
  guides: [
    {
      name: 'analytics',
      title: 'Read your analytics',
      description: 'How many people visit your booking pages, how many book, and where they come from.',
      words: 'stats statistics report numbers visitors conversion rate traffic utm campaign source popular busiest insights dashboard',
      needs: 'analytics',
      related: ['measure-with-google', 'share-your-link', 'download-bookings'],
      body: `
Open **Analytics**. On a phone, it’s under **More**. Choose 30 days, 12 weeks or 12 months at the top.

![Visitors, booking rate, bookings and cancellations, with a chart of bookings over time](analytics)

## What the numbers mean

| Number | What it is |
| **Visitors** | People who opened a booking page. Each one counts once a day |
| **Booking rate** | How many of those visitors booked |
| **Bookings** | Bookings made in that time, whenever the meeting is |
| **Cancelled** | How many of those were cancelled, and how many by guests |

Under each one, once you’ve been here long enough, is how it compares with the same length of time before.

## What to look at first

- **From visit to booking** shows where people stop. Many visitors but few who choose a time? You may have too few times open. Many who choose a time but don’t book? You may be asking too many questions.
- **Popular days** and **Popular times** show when people want to meet. Open more hours then.
- **Where visitors come from** shows which websites and campaigns send people to you.

## See how one post or ad does

Add a name to the end of the link you share there, like \`?utm_source=newsletter\`. It shows up under **Where visitors come from**.

## Look at part of it

Choose one event type at the top, if you have several. On a team, owners and administrators can also choose one person or one group. Members see the bookings they host.

## Good to know

- Your own visits aren’t counted while you’re signed in. Neither are bookings you add yourself, or robots.
- We don’t use cookies to count visitors.
- **Download** gives you the numbers for a spreadsheet.
`,
    },
    {
      name: 'measure-with-google',
      title: 'Google Analytics and Meta Pixel',
      description: 'See visits and bookings in your own accounts, next to your website or ads.',
      words: 'ga4 google tag facebook pixel instagram ads tracking conversion measurement id retargeting cookies consent',
      needs: 'measuring',
      related: ['analytics', 'put-it-on-your-website', 'your-color'],
      body: `
1. Open **Settings → Booking page**. For a business, the owner opens **Settings → Business**.
2. Find **Google Analytics and Meta Pixel**.
3. Paste your **Google Analytics measurement ID**, your **Meta Pixel ID**, or both. The next part says where to find them.
4. Save it.

To stop, clear the box and save again.

## Where to find the IDs

- Google Analytics: open Admin, then Data streams, and choose your website. The ID starts with \`G-\`.
- Meta: open Events Manager, then Data sources. The ID is a long number. Meta also calls it a dataset ID.

## What they get

- The page someone opened, and the website or campaign they came from
- When they book, as \`booking_made\` in Google Analytics and \`Schedule\` in Meta

They never get a guest’s name, email address or answers from us.

## Guests are asked first

In most countries, nothing loads until your guest says yes. So these numbers are lower than the ones in [your analytics here](/help/analytics), which count everyone.

In the United States, Canada outside Quebec, Australia and New Zealand, visits are counted unless the guest turns it off.
`,
    },
    {
      name: 'your-profile',
      title: 'Your name, photo and link',
      description: 'Change what guests see at the top of your booking page.',
      words: 'edit profile picture avatar username url slug rename bio about website change link',
      related: ['share-your-link', 'your-color', 'business-details'],
      body: `
## Your name and photo

1. Open **Settings → Profile**.
2. Change your **Display name**, or add a photo. Large photos are made smaller for you.
3. Save it.

Guests see both on your booking page and in emails. A clear photo of your face helps them know they’re in the right place.

## A few words about you

On your own account, **About you** is on the same page. You can add a line or two, your website and an email address for questions. All of it is optional.

## Your link

1. Open **Settings → Booking page**.
2. Under **Your link**, type a new one and save it.

If someone has it already, we’ll say so. Links you’ve shared before keep working, and go to the new one.

Each event type has its own link too, after yours. You can change it in the event type.
`,
    },
    {
      name: 'business-details',
      title: 'Business details',
      description: 'Your business’s name, logo, link, description and opening hours.',
      words: 'company name logo opening hours address website contact email business settings rename',
      related: ['your-color', 'start-a-team', 'your-profile'],
      body: `
Only the owner can change these. Open **Settings → Business**.

- **Business name** is on your booking page and in every email.
- Your logo shows best if it’s square.
- **Booking link** is the address of your booking page. If you change it, links you’ve shared before keep working.
- **About**, **Website** and **Contact email** are optional, and show at the top of your booking page.
- **Your color** is part of Team. See [Your color, photo and logo](/help/your-color).

## Opening hours

Set these if your business is only open at certain times. Guests can book when both the business and the host are open.

If you leave them alone, each person’s [own hours](/help/weekly-hours) decide.
`,
    },
    {
      name: 'buy-a-plan',
      title: 'Buy Pro or Team',
      description: 'Pay once, get a receipt, and get your money back if it isn’t right.',
      words: 'upgrade purchase billing receipt invoice refund cancel subscription renew lifetime payment card pro team seats money back guarantee',
      general: true,
      related: ['plans', 'start-a-team', 'invite-people'],
      body: `
1. Open **Settings → Plan**.
2. For Pro, choose the button to get it. For a business, choose your **Team size** first.
3. Pay by card on Stripe’s page.

It’s on as soon as you’re back. You pay once. It isn’t a subscription, so there’s nothing to renew or cancel.

If you don’t have an account yet, you can start from our [pricing](/#pricing) instead. Choose Pro, or Team and how many people it’s for. You create your account, then pay.

| | You pay, once |
| Pro, for one person | ${price.pro} |
| Team, for the first person | ${price.first} |
| Team, for each person after | ${price.extra} |

Not sure which one you need? See [Free, Pro and Team](/help/plans).

## Your receipt

It’s sent to the email address you sign in with, right after you pay.

## From Pro to Team

Pro counts as the first person, so you only pay for the people you add. See [Start a team](/help/start-a-team).

## More people later

Open **Settings → Plan** again and choose a bigger team. Each new person is ${price.extra}, once. A team can have up to ${MAX_TEAM_SEATS} people.

## Get your money back

If it isn’t right for you, [email us](/support) within 14 days of paying, and we refund that payment in full. You go back to what you had before it. What you’ve set up keeps working, and nobody is taken off your team.
`,
    },
    {
      name: 'your-password',
      title: 'Your password and email',
      description: 'Change your password, or sign in without one.',
      words: 'forgot password reset login log in sign in magic link change email address locked out google sign in',
      general: true,
      related: ['your-data', 'your-profile'],
      body: `
## Change your password

1. Open **Settings → Account**.
2. Under **Password**, choose **Choose a new password**.
3. We email you a link. Open it, and type the new one.

## Forgot your password?

On the sign-in page, choose **Forgot your password?** We email you a link to choose a new one. If it says the link has expired, ask for another.

## Sign in without a password

- Choose **Email me a sign-in link instead**, and open the link we send.
- Or choose **Continue with Google**, if your account uses the same email address. You don’t need a password with either.

## Your email address

It’s how you sign in, and where we tell you about bookings. You can see it in **Settings → Profile**. The app can’t change it, so if you need to, [write to us](/support).
`,
    },
    {
      name: 'your-data',
      title: 'Download your data, or delete your account',
      description: 'Take your bookings with you, and close your account for good.',
      words: 'delete account close cancel remove gdpr privacy export leave data erase',
      general: true,
      related: ['download-bookings', 'your-password', 'your-details'],
      body: `
## Download your bookings first

Open **Settings → Account** and choose **Download CSV**. It opens in any spreadsheet. If you have more than one account, switch to each and download it there. See [Download your bookings](/help/download-bookings).

## Delete your account

1. Open **Settings → Account**, and find **Delete your account**.
2. Read what it deletes. It’s listed for your own account.
3. Sign in again if we ask you to. It’s to make sure it’s you.
4. Type the words it asks for, then choose **Delete my account for good**.

> This can’t be undone, and we can’t bring anything back.

## What happens

- Your booking links stop working.
- Bookings still to come are cancelled, and your guests are told.
- Your Google Calendar is disconnected. Events that are already on it stay there.
- Pro, or your team’s seats, go too. They can’t be moved to a new account. If you paid in the last 14 days, [ask for your money back](/help/buy-a-plan) before you delete.

## If you’re on a team

You leave it, and it keeps the bookings you hosted, without your name. To have someone else take the ones still to come, ask the owner to [remove you](/help/invite-people) first. They can hand them over.

## If it says you can’t yet

It tells you what’s in the way:

- Your business has other people in it. Make one of them the owner, or remove them first.
- Guests have paid for bookings that are still to come. Cancel those first, so you can see that each refund went through.
`,
    },
    {
      name: 'webhooks',
      title: 'Webhooks',
      description: 'Tell your own software when something is booked, moved or cancelled.',
      words: 'api developer integration automation signature secret json payload endpoint',
      needs: 'webhooks',
      own: true,
      body: `
Add a webhook in **Settings → Integrations**. We send a signed message to your address each time something is booked, moved or cancelled, and try again if it doesn’t arrive.
`,
    },
  ],
}
