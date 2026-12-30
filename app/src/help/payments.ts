import { DUE_IN, MAX_LINES } from '@/lib/booking/invoice-lines'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import { price } from './facts'
import type { Section } from './guides'

export const payments: Section = {
  id: 'payments',
  title: 'Getting paid',
  about: 'Take cards for meetings, packages and anything else, on your own Stripe account.',
  guides: [
    {
      name: 'connect-stripe',
      title: 'Connect Stripe',
      description: 'The first step before anyone can pay you, and what to do if it gets stuck.',
      words: 'stripe account setup bank payout verify identity connect payments not ready finish setting up needs more information',
      related: ['charge-for-a-booking', 'fees', 'refunds'],
      body: `
Guests pay you through Stripe, a company that handles card payments. The money goes to your own Stripe account, never through us.

> For now, you can only take payments if you or your business are in the United States. Your guests can pay from anywhere.

1. Open **Settings → Integrations**.
2. On the Stripe card, choose **Connect Stripe**.
3. Answer Stripe’s questions: who you are, what you do, and which bank account to pay. If you already use Stripe, sign in with it to reuse your details.
4. You come back here when you’re done. When the card says **Ready to take payments**, you are.

On a team, the owner does this, or an administrator the owner trusts with finances. A business and your own account each have a Stripe account of their own.

## If it doesn’t say you’re ready

- **Finish setting up** means you left before the end. Choose **Continue setup** to pick up where you stopped.
- **Needs more information** means Stripe wants something else, such as a photo of your ID. Choose **Update details** to see what.
- If it says Stripe is reviewing your details, there’s nothing to do but wait. Stripe emails you if it needs anything.

## What you can do next

- [Charge for an event type](/help/charge-for-a-booking)
- [Sell a package of sessions](/help/packages)
- [Take a payment for anything else](/help/payment-links)
- [Send an invoice](/help/invoices)
`,
    },
    {
      name: 'charge-for-a-booking',
      title: 'Charge for an event type',
      description: 'Guests pay by card when they book.',
      words: 'price paid meeting charge money cost fee deposit payment at booking paid event dollars currency',
      related: ['connect-stripe', 'refunds', 'fees', 'discount-codes'],
      body: `
1. [Connect Stripe](/help/connect-stripe), if you haven’t yet.
2. Open the event type, then **Price**.
3. Type what it costs, in US dollars. Leave it blank to make it free.
4. Under **Full refund if they cancel at least**, say how many hours before.
5. Choose **Save changes**.

![The Price part of an event type, with a price and a refund rule](price)

Guests see the price before they pick a time. After filling in their details, they pay on Stripe’s page, and then it’s booked. We hold their time for 30 minutes while they pay. If they don’t, it’s free for someone else.

## Prices that differ

- **By length.** If guests can choose how long to meet, each length has its own price. See [Let guests choose the length](/help/several-lengths).
- **By person.** For a [group event](/help/group-events), each guest pays for their own place.
- **For one client.** Give them a [client link](/help/client-links) with its own price, or a [discount code](/help/discount-codes).

## If you accept each booking first

Nobody pays until you say yes. When you accept, we email the guest a link to pay. They have a day, or less if the meeting is sooner, before the time is freed.

## Good to know

- Prices are in US dollars. Guests can pay from any country, and their bank changes the money.
- We don’t work out sales tax. If you have to charge it, include it in the price.
- Meetings you [book for a guest](/help/book-for-a-guest) yourself are free for them.
- Changing the price only changes it for new bookings.
`,
    },
    {
      name: 'packages',
      title: 'Packages',
      description: 'Sell several sessions for one price, and let buyers book them when they like.',
      words: 'bundle block sessions prepaid sell course credits coaching package pack of lessons',
      needs: 'selling',
      related: ['client-links', 'payment-links', 'discount-codes', 'refunds'],
      body: `
1. Open **Payments**, then **Packages**. On a phone, Payments is under **More**.
2. Choose **New package**.
3. Give it a name, the number of **Sessions** (up to ${MAX_SESSIONS}) and the **Price for all of them**.
4. Say how long each session is and where it happens. To save time, copy an event type under **Start from**.
5. Choose **Create package**, then copy its link.
6. Send the link to whoever wants it, or put it on your website.

![The Packages page, with what each one costs and how many have been sold](packages)

## What the buyer does

1. They open the link, type their name and email, and pay on Stripe’s page.
2. They get an email with a receipt and their own private link.
3. They book their sessions with that link, all at once or a few at a time. It always says how many are left.

You get an email too, and can see who bought it and how many sessions they have left when you open the package.

## When a session is cancelled

It goes back to them, so they can book it again. The money stays with you. To give it back, see [Refunds](/help/refunds).

## Good to know

- A package isn’t listed on your booking page. People need its link.
- Changing a package only changes it for the next buyer.
- When you turn one off, nobody else can buy it. People who already have can still book their sessions.
- If a client has paid you some other way, use a [client link](/help/client-links) instead. It works the same, without the payment.
`,
    },
    {
      name: 'payment-links',
      title: 'Payment links',
      description: 'Take a payment for anything, without a booking.',
      words: 'pay link deposit sell product materials tip one-off payment checkout request money',
      needs: 'selling',
      related: ['invoices', 'packages', 'discount-codes'],
      body: `
1. Open **Payments**, then **Payment links**.
2. Choose **New payment link**.
3. Say **What it’s for** and the **Amount**. Add **Details** if there’s anything they should know first.
4. Choose **Create link**, then copy it and send it.

Anyone with the link can pay, as many times as they like. They get a receipt, and you get an email. Open the link’s page to see everyone who has paid.

![The Payment links page, with two links and how many payments each has had](payment-links)

## Payment link or invoice?

| | Payment link | Invoice |
| Who it’s for | Anyone you give it to | One person |
| How many can pay | Any number of people | One, once |
| Has a due date | No | Yes |
| Good for | Deposits, materials, tickets | Work you’ve done for someone |

## Good to know

- To stop taking payments, choose **More**, then **Turn off**. You can turn it on again later.
- You can change the amount. What people have already paid stays the same.
- Everyone pays the same amount. For someone who should pay less, make a [discount code](/help/discount-codes).
`,
    },
    {
      name: 'invoices',
      title: 'Invoices',
      description: 'Send someone a bill they can pay online, and see when it’s paid.',
      words: 'bill invoice due date overdue billing client unpaid mark as paid send',
      needs: 'selling',
      related: ['payment-links', 'fees', 'refunds'],
      body: `
1. Open **Payments**, then **Invoices**.
2. Choose **New invoice**.
3. Type their name and email.
4. Under **What they’re paying for**, add a line for each thing, with how many and the price of each. There’s room for ${MAX_LINES}.
5. Choose when it’s **Due**: today, or in ${DUE_IN.filter(Boolean).join(', ').replace(/, (\d+)$/, ' or $1')} days. Add a **Note** if you like.
6. Choose **Send invoice**.

They get an email with a button to pay on Stripe’s page. You get one when they do.

![The Invoices page, with two waiting to be paid and one that has been](invoices)

## Keep track

The list shows what’s **Waiting**, **Overdue** and **Paid**, and how much is still to come. We don’t chase late ones for you. To remind someone, choose **Send again**.

## Paid another way, or sent by mistake

Next to the invoice, choose **More**, then:

- **Mark as paid** if they gave you cash or sent a bank transfer.
- **Cancel invoice** if it’s wrong. They can’t pay it any more. We don’t email them about it.

Neither can be undone. An invoice can’t be changed once it’s sent, so to fix one, cancel it and send another.

## Good to know

Stripe charges a small fee for each invoice that’s paid, on top of its usual card fee.
`,
    },
    {
      name: 'discount-codes',
      title: 'Discount codes',
      description: 'Take money off with a code people type before they pay.',
      words: 'coupon promo code voucher sale percent off offer free deal',
      needs: 'selling',
      related: ['charge-for-a-booking', 'packages', 'payment-links'],
      body: `
1. Open **Payments**, then **Discount codes**.
2. Choose **New code**.
3. Type the **Code** people will use, like \`WELCOME10\`. It can have letters, numbers and dashes.
4. Under **Takes off**, choose a percentage or an amount in dollars.
5. If you like, set a **Last day** and the **Most uses**.
6. Choose **Create code**.

![The Discount codes page, with three codes and how often each has been used](discount-codes)

## How people use it

When they’re about to pay, they choose **Have a discount code?** and type it. They see the new price before they pay. Capitals don’t matter.

A code works on every event type with a price, every package and every payment link. It can’t be used on an invoice, so take the discount off the price there.

## Good to know

- If a code takes off the whole price, they don’t need a card. It’s booked right away.
- The most uses are for everyone together, not for each person.
- A code works until midnight at the end of its last day.
- Turning a code off or deleting it doesn’t change what people have already paid.
`,
    },
    {
      name: 'refunds',
      title: 'Refunds',
      description: 'When guests get their money back by themselves, and when you do it.',
      words: 'refund money back cancel return chargeback dispute partial refund failed',
      related: ['charge-for-a-booking', 'find-bookings', 'fees'],
      body: `
## Bookings

You decide how late a guest can cancel and still be refunded. It’s under **Price** in the event type.

| Who cancels | What happens |
| The guest, in time | They get all of it back, automatically |
| The guest, too late | They aren’t refunded, and we tell them so before they cancel |
| You | They always get all of it back, automatically |
| The guest, after you moved it or changed the host | They get all of it back, however late it is |

Moving a booking doesn’t refund or charge anyone.

## Refund someone who cancelled too late

You can still choose to. Find the payment in your [Stripe Dashboard](https://dashboard.stripe.com) and refund it there. You can give back all of it or part of it.

## Packages, payment links and invoices

Refund these in Stripe too. When you open a package or payment link, each buyer has a **See in Stripe** link that takes you to their payment.

If you refund all of a package, the buyer’s private link stops working. Sessions they’ve already booked stay on until you cancel them.

## How long it takes

It usually shows on their card within 5 to 10 business days, depending on their bank.

## If a refund fails

The booking says **Refund failed**. It often means there isn’t enough money in your Stripe account to give back. Open your Stripe Dashboard, see what it says, and refund it from there.

## What it costs you

Stripe doesn’t give back its own fee when you refund a payment. If you’re on Free, our share goes back to you.
`,
    },
    {
      name: 'fees',
      title: 'Fees, and when the money arrives',
      description: 'What we take, what Stripe takes, and how money gets to your bank.',
      words: 'commission percentage cut processing fee payout payday bank transfer how much cost when do I get paid',
      related: ['connect-stripe', 'plans', 'refunds'],
      body: `
## What we take

- **On Free, ${price.fee} of each payment.** It comes out before the money reaches you.
- **On Pro and Team, nothing.**

## What Stripe takes

Stripe charges a fee for each payment, whatever plan you’re on with us. It depends on the card. [See Stripe’s prices](https://stripe.com/pricing).

## When it reaches your bank

Stripe pays you, not us. Your money shows in your [Stripe Dashboard](https://dashboard.stripe.com) right after someone pays, and Stripe sends it to your bank on a schedule. Your first payout usually takes a week or two, while Stripe checks your details. After that, it’s often a few days.

You can see your schedule, and change it, in Stripe.

## If someone disputes a payment

Their bank asks for the money back, and Stripe emails you. Answer in your Stripe Dashboard, before the date it gives. Your booking’s details, and your [cancellation policy](/help/after-booking), are useful to send. We don’t decide disputes or charge you for them, but Stripe may.
`,
    },
  ],
}
