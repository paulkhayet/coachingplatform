# Taking real payments: Stripe checklist

schedulefa.st runs on Stripe’s test mode, so no real money moves yet. This is how to switch it to live. Written 2026-12-25 from the app’s code and Stripe’s help pages. Stripe sometimes renames its buttons, so yours may differ slightly.

Two things use Stripe:

- **People paying us** for Pro ($49) or Team ($49 for the first person, $24 for each one after).
- **Guests paying hosts** for bookings, through the host’s own Stripe account. Stripe calls this Connect.

| Step | Who | When |
|---|---|---|
| 1. Verify the business | You | Done. Checked 2026-12-26 |
| 2. Finish the Connect setup | You | Done 2026-12-29, except the icon |
| 3. Put the test-connection fix on the live site | Claude | Done 2026-12-25 |
| 4. Switch the site to live | You, with Claude | Done 2026-12-26, except moving Vercel to Pro |
| 5. Check it works | Both | Buying works. Hosts connecting and a real card aren’t tested yet |

**Never paste a key or signing secret into a chat, an email or a file in this project.** They go from Stripe straight into Vercel. The code on GitHub is public.

## 1. Verify the business

**Done.** On 2026-12-26 Stripe’s account status showed payments and payouts active, with nothing left to complete.

- [x] Open [Stripe’s verification page](https://dashboard.stripe.com/account/onboarding) and finish everything it asks for. Have ready:
  - your ID
  - your tax number (your SSN, or an EIN if you have a company)
  - the bank account for payouts
- [x] Check the country is right. Stripe doesn’t let you change it afterwards.
- [x] In [public details](https://dashboard.stripe.com/settings/public), check what customers will see:
  - the name is schedulefa.st, with nothing left from findatime.org
  - the website is https://www.schedulefa.st
  - the name on card statements is one people will recognize, like SCHEDULEFA.ST
  - you’re happy for the support email, phone and address to be public, because receipts can show them. Look twice if it’s your home address. **A street address and phone number are filled in, so check you’re happy with both.**
- [ ] Turn on two-step sign-in in [personal details](https://dashboard.stripe.com/settings/user). Stripe recommends a passkey.

If Stripe asks what you sell, you can use this:

> schedulefa.st is online scheduling software. People share a booking link and guests pick a time. We sell a one-time license: $49 for one person, or $49 plus $24 for each additional person for teams. Hosts can also connect their own Stripe account to charge their guests directly. On our free plan we take a 1% fee on those payments; with a paid license we take none.

## 2. Finish the Connect setup

This lets hosts charge for bookings. The answers in Stripe’s [platform profile](https://dashboard.stripe.com/settings/connect/platform-profile) match the app: hosts collect payments directly, and Stripe collects its own fees and covers negative balances.

- [x] On [Set up Connect](https://dashboard.stripe.com/connect/set-up), do the last step, **Confirm final details**. Done on 2026-12-29: sellers collect payments directly, and the industry is business management software. Stripe said it would review this, but showed no review in progress afterwards, and its **Create account** button turned on.
- The “Negative balance liability acknowledgement” on the platform profile page stays “Unacknowledged”, and that’s fine. Stripe says it’s for platforms that manage credit and fraud risk or process payments themselves. We leave both to Stripe and the host.

- [x] Open [Connect settings](https://dashboard.stripe.com/settings/connect) in live mode and finish anything still open. If it asks how our setup works:
  - hosts have their own full Stripe accounts and use Stripe’s own dashboard
  - guests pay the host directly, and the host is the seller
  - Stripe collects hosts’ details on its own pages, and covers losses from hosts who can’t pay
  - hosts pay Stripe’s fees. We add a 1% application fee for hosts on Free, and none for Pro or Team
- [ ] Replace the icon in [Branding](https://dashboard.stripe.com/settings/branding). It’s still an old one with two arrows. Use `app/public/brand/app-icon-512.png`. The name and color are already right. Customers see the icon when they pay, and hosts when they connect.

Selling Pro and Team doesn’t depend on this step. If step 1 is approved first, we can go live and let paid bookings follow.

## 3. Put the test-connection fix on the live site

- [x] Fixed and tested on 2026-12-25 (D-122).
- [x] On the live site since 2026-12-25.

Before the fix, a host who connected Stripe in test mode would still have shown “Ready to take payments” after the switch, with no button to connect again, and their guests couldn’t have paid. Now a test connection counts as not connected once the site is live, so the host sees **Connect Stripe** again. Until they connect, guests can’t book their paid event types.

## 4. Switch the site to live

Do this in one sitting, with Claude open. First turn off test mode in Stripe, so you’re looking at the live account.

### Tell Stripe where to send updates

Stripe needs two webhooks, both with the same address:

```text
https://www.schedulefa.st/api/stripe/webhook
```

In [Webhooks](https://dashboard.stripe.com/webhooks), click **Create an event destination** and make each one with these settings:

| | First | Second |
|---|---|---|
| Listen to | **Your account** | **Connected accounts** |
| Payload format | **Snapshot** (not Thin) | **Snapshot** (not Thin) |
| API version | `2026-12-16.endive` | `2026-12-16.endive` |
| Destination type | Webhook endpoint | Webhook endpoint |
| Its secret goes in | `STRIPE_PLATFORM_WEBHOOK_SECRET` | `STRIPE_WEBHOOK_SECRET` |

- [x] **First: Your account.** Choose these events:
  - `checkout.session.completed`
  - `charge.refunded`
- [x] **Second: Connected accounts.** Choose these events:
  - `account.updated`
  - `account.application.deauthorized`
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.expired`
  - `charge.refunded`
  - `invoice.paid`
  - `invoice.voided` (for invoices, D-174; added 2026-12-30)
  - `invoice.marked_uncollectible` (added 2026-12-30)
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`

**Both were made on 2026-12-26** and are named “1 - Your account” and “2 - Connected accounts”. The app’s own version, `2026-10-28.endive`, is no longer in Stripe’s list. A later release with the same name is safe, because [Stripe only makes breaking changes when the name changes](https://docs.stripe.com/api/versioning).

In the second list, `checkout.session.async_payment_succeeded` is for money that took days to clear (D-131), and `charge.refunded` is how a host on Free gets our 1% back when they refund a guest. `invoice.paid` is how a business hears that an invoice was paid, and the two after it say when one was cancelled in Stripe (D-174). Without those two, the app still finds out when somebody opens the list. The last three were only for coaching packages, which are gone (D-136). The app notes them and does nothing, so they can be unticked.

### Make the live key

- [x] In [API keys](https://dashboard.stripe.com/apikeys), click **Create secret key**, choose that you’re building your own integration, and give it full access. Name it “schedulefa.st production”.
- [x] Stripe shows the key **once**. Keep that page open until it’s saved in Vercel.

Stripe prefers keys with fewer permissions. Full access is the simplest start, because a missing permission would only show up when somebody’s payment failed.

### Move Vercel to its Pro plan

- [ ] The site is on Vercel’s free Hobby plan, which [Vercel’s terms](https://vercel.com/legal/terms) limit to personal or non-commercial use. They also let Vercel take down a Hobby site without notice. Upgrade in Vercel → Settings → Billing before the first real sale. It was $20 a month on 2026-12-26.

### Put all three in Vercel

- [x] In the Vercel project, go to Settings → Environment Variables. For **Production only**, set:

  | Name | Value |
  |---|---|
  | `STRIPE_SECRET_KEY` | the live key, which starts with `sk_live_` or `rk_live_` |
  | `STRIPE_PLATFORM_WEBHOOK_SECRET` | the first webhook’s secret (**Reveal secret** on its page, starts with `whsec_`) |
  | `STRIPE_WEBHOOK_SECRET` | the second webhook’s secret |

  On 2026-12-26 all three covered Production only, so their values can simply be replaced (**⋯** → **Edit**).
- [x] If a variable covers Preview as well as Production, don’t overwrite it. Untick Production on the old one, then add a new one for Production. Test copies of the site have to stay in test mode.
- [x] Change all three before redeploying. A live key with an old secret means Stripe’s updates are refused.
- [x] Redeploy Production. Nothing changes until you do.

## 5. Check it works

**Don’t buy it with your own card to test it.** Stripe’s terms don’t allow test purchases with real cards. A code that makes it free tests nearly all of it.

- [x] **It’s live.** In schedulefa.st, open Settings → Plan. The “Test mode” label is gone. On 2026-12-26 it was, and **Get Pro** opened a live payment page for $49.
- [x] **Buying works.** Done on 2026-12-26 with a code that could only be used once.
  1. In Stripe’s live mode, create a coupon for 100% off, with a promotion code that can be used once.
  2. In a personal account on Free, click **Get Pro**, enter the code and finish.
  3. The Plan page should say Pro is on.
- [x] **Stripe can reach us.** The “Your account” webhook answered 200 on 2026-12-26. “Connected accounts” gets its first event when a host connects Stripe, so check it then. In Webhooks, open the “Your account” one. The purchase should show as delivered, with a 200 response. Do this even if Pro turned on, because the app also checks for itself when you come back from paying.
- [ ] **Hosts can connect.** In an account with Pro or Team, open Settings → Integrations and click **Connect Stripe**. This asks for real business details, so use a business that will really take payments. It should end at “Ready to take payments”, and the note about a test account should be gone.
- [ ] **Watch the first real sale.** The free code doesn’t test a real card charge, a receipt or a refund. When the first sale comes in, check that the payment is in Stripe and the buyer has their plan.

If something’s wrong, put the test key and both test secrets back in Vercel and redeploy. Don’t do that once somebody has really paid: their plan would stop showing until the live key is back.

## What changes once it’s live

- **Test purchases stop counting.** Anyone who got Pro or Team with a test card goes back to Free. Nothing they set up is deleted, and plans you gave away stay.
- **Hosts connect Stripe again.** Anyone who connected in test mode has to, because a test account can’t take real payments. That includes you, if you charge for bookings.
- **Bookings paid with a test card can’t be refunded from the app.** No real money moved, so there’s nothing to give back. Cancel any that are left before the switch.
- **Products and prices make themselves.** The first checkout creates them in Stripe. Don’t add them by hand.
- **Refunds are done in Stripe.** Refund a payment in full and the plan ends by itself. A partial refund leaves it on. Our terms promise a full refund within 14 days, and Stripe keeps its processing fee when you refund.

## Good to know

- **Hosts need to be in the US to charge for bookings.** The app only creates US Stripe accounts, and only charges in dollars. Anyone can buy Pro or Team.
- **We don’t add sales tax.** Our terms say prices are “plus any applicable taxes”, but the app never charges any. Some states tax software, so ask an accountant before sales pick up.

## Stripe’s own pages

- [Set up your account](https://docs.stripe.com/get-started/account/set-up)
- [Go-live checklist](https://docs.stripe.com/get-started/checklist/go-live)
- [Webhooks](https://docs.stripe.com/webhooks)
- [API keys](https://docs.stripe.com/keys)
- [Testing](https://docs.stripe.com/testing)
- [Free orders with a 100% code](https://docs.stripe.com/payments/checkout/no-cost-orders)
- [Refunds](https://docs.stripe.com/refunds)
