import type { Metadata } from 'next'
import Link from 'next/link'
import { PRO } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { ACCOUNT_PATH } from '@/lib/settings-paths'
import { CONTACT_EMAIL, OPERATOR, POLICIES_UPDATED } from '@/lib/site'

export const metadata: Metadata = { title: 'Terms of Service' }

export default function TermsPage() {
  const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
  return (
    <article>
      <h1>Terms of Service</h1>
      <p className="text-muted-foreground text-sm">Last updated {POLICIES_UPDATED}</p>

      <p>
        These terms apply to your use of schedulefa.st, operated by {OPERATOR} (“we”, “us”). By creating an account or using
        schedulefa.st, you agree to them. If you use schedulefa.st on behalf of a business, you agree on behalf of that business. Guests
        don’t need an account to book, but these terms cover their use of schedulefa.st too.
      </p>

      <h2>The service</h2>
      <p>
        schedulefa.st is an online scheduling tool: you share a link, people book time with you, and we connect the booking to your calendar
        and send the emails. It is in early access: features are being added and may change, and we may occasionally need to pause the service
        for maintenance.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be at least 18 years old to create an account.</li>
        <li>Give accurate information and keep your sign-in details secure. You are responsible for activity in your account.</li>
        <li>Don’t choose a link or name that pretends to be someone else. We may ask you to change it.</li>
        <li>Owners of a business account decide who on their team has access, and are responsible for the people they invite.</li>
      </ul>

      <h2>You and the people who book with you</h2>
      <ul>
        <li>You are responsible for the information you ask your guests for and how you use it. Ask only for what you need, and don’t ask for passwords, card numbers or similar details.</li>
        <li>Your services, prices, cancellation and refund rules, and your agreements with guests are between you and them. schedulefa.st provides the tools; it is not a party to those agreements.</li>
        <li>Check important bookings yourself. Calendars, emails and other services we depend on can be late or fail.</li>
        <li>If you keep records about clients, you must have the right to collect and use them, including any consent required from a parent or guardian for a child’s information.</li>
        <li>Do not upload files you don’t have the right to share, or anything harmful such as malware.</li>
      </ul>

      <h2>Free and Pro</h2>
      <ul>
        <li>
          <strong>Free:</strong> you can use schedulefa.st for free within the free plan’s limits, which are shown on our{' '}
          <Link href="/#pricing">pricing</Link> page. We may change those limits; if we do, what you’ve already set up keeps working.
        </li>
        <li>
          <strong>Pro</strong> is for personal accounts and is a single payment of {formatCents(PRO.cents)}, plus any applicable taxes. It is not a
          subscription: nothing renews and there is nothing to cancel.
        </li>
        <li>
          <strong>How long Pro lasts:</strong> Pro stays on your account for as long as we run schedulefa.st. It covers the Pro features shown when
          you buy it and improvements to them. We may sell new kinds of features separately. If we ever close schedulefa.st, we will tell
          you at least 60 days before, so you can download your bookings and make other plans.
        </li>
        <li><strong>One account:</strong> Pro belongs to the account you bought it for. It can’t be shared, resold or moved to another account.</li>
        <li>
          <strong>Refunds:</strong> if Pro isn’t right for you, email us within 14 days of paying and we will refund you in full. Your account then
          goes back to Free, and what you’ve set up keeps working. After 14 days we don’t give refunds, except where the law requires it.
        </li>
        <li>
          <strong>Fair use:</strong> schedulefa.st is for scheduling real meetings. If an account’s volume is far beyond what one person could host, or
          puts the service at risk for others, we will contact you, and may limit it while we work it out.
        </li>
      </ul>

      <h2>Subscriptions for business accounts</h2>
      <ul>
        <li>
          <strong>Solo and Team</strong> are billed in advance, yearly or monthly, at the prices shown when you subscribe, plus any applicable
          taxes. They renew automatically at the end of each period until you cancel.
        </li>
        <li>
          <strong>Team</strong> is billed per person. You choose how many people to pay for. If your team grows past that, a person is added and
          charged right away for the rest of the period. You can lower the number in Settings → Subscription.
        </li>
        <li>
          <strong>Cancelling:</strong> you can cancel any time in Settings → Subscription. Your plan stays active until the end of the period
          you paid for, then your business moves to the free plan. We don’t refund partial periods, except where the law requires it.
        </li>
        <li>
          <strong>Failed payments:</strong> if a renewal payment fails, Stripe will retry it and we may email you. If it can’t be collected,
          your business moves to the free plan.
        </li>
        <li>
          <strong>Price changes:</strong> we will give you at least 30 days’ notice by email before a price change applies to your
          subscription, and it applies from your next renewal.
        </li>
      </ul>

      <h2>Payments from your guests</h2>
      <p>
        If your account can take payments, guests pay you directly through your own Stripe account. Stripe’s terms, including the{' '}
        <a href="https://stripe.com/connect-account/legal" target="_blank" rel="noreferrer">Stripe Connected Account Agreement</a>, apply to
        those payments. schedulefa.st takes no fee on them; Stripe’s processing fees apply. You are responsible for refunds, disputes and
        taxes on your own sales.
      </p>

      <h2>Other services</h2>
      <p>
        Some features connect to services run by others, such as Google Calendar, Google Meet, Zoom and Stripe. Your use of them is also
        subject to their terms, and we are not responsible for their availability.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not use schedulefa.st to break the law, to deceive, harm or harass anyone, to send spam, to collect information people wouldn’t
        expect you to, or to try to access data that isn’t yours or disrupt the service.
      </p>
      <p>
        If you see a booking page that does any of this, or that uses your work or name without permission, email {email} with the link and
        what’s wrong. We will look into it and may take the page down.
      </p>

      <h2>Your content</h2>
      <p>
        You own the information you put into schedulefa.st. You give us permission to store and process it only as needed to provide the
        service to you. How we handle personal information is described in our <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>No warranty</h2>
      <p>
        schedulefa.st is provided “as is” and “as available”, without warranties of any kind, to the extent the law allows. We work to keep
        it reliable and secure, but we can’t promise it will always be available or error-free.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, we are not liable for indirect or consequential losses, or for lost profits or data, arising from your
        use of schedulefa.st, and our total liability is limited to US$100 or the amount you paid us in the 12 months before the claim,
        whichever is more.
      </p>
      <p>
        Some places don’t allow some of these limits, so they may not all apply to you. Nothing in these terms takes away rights the law
        gives you as a consumer, or limits liability that the law doesn’t let us limit.
      </p>

      <h2>Claims caused by your use</h2>
      <p>
        If someone makes a claim against us because of what you did with schedulefa.st, such as breaking these terms, breaking the law or a
        disagreement with one of your guests, you agree to cover the reasonable costs that claim causes us, to the extent the law allows.
      </p>

      <h2>Ending your use</h2>
      <p>
        You can delete your account at any time in <Link href={ACCOUNT_PATH}>Settings → Account</Link>. That cancels bookings still to come,
        tells your guests, ends any subscription straight away, and can’t be undone. If other people depend on the account, for example a
        team, clients or guests who have already paid, that page tells you what to sort out first.
      </p>
      <p>
        We may suspend or close accounts that break these terms. Unless it’s urgent or the law prevents it, we will tell you why and give you
        a chance to put it right.
      </p>

      <h2>If we disagree</h2>
      <p>
        If something goes wrong, email {email} first and give us 30 days to sort it out with you. Most problems can be solved that way. This
        doesn’t stop either of us from going to court or to a consumer authority.
      </p>

      <h2>Changes to these terms</h2>
      <p>If we change these terms, we will update the date above, and for significant changes we will let account holders know by email before they take effect.</p>

      <h2>The small print</h2>
      <ul>
        <li>These terms and the <Link href="/privacy">Privacy Policy</Link> are the whole agreement between you and us about schedulefa.st.</li>
        <li>If a court finds that part of these terms can’t be enforced, the rest still applies.</li>
        <li>If we don’t act on a breach straight away, we can still act on it later.</li>
        <li>You can’t transfer your agreement with us to someone else. If someone else takes over running schedulefa.st, we may transfer it to them, and we will tell you first.</li>
      </ul>

      <h2>Contact</h2>
      <p>Questions about these terms: {email}.</p>
    </article>
  )
}
