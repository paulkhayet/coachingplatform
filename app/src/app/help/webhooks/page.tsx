import type { Metadata } from 'next'
import Link from 'next/link'
import { GuidePage } from '@/components/help/guide-page'
import { SUPPORT_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import { EVENTS } from '@/lib/webhooks/words'

export const metadata: Metadata = {
  title: 'Webhooks',
  description: 'What schedulefa.st sends to your own software when something is booked, moved or cancelled, and how to check it.',
}

const EXAMPLE = `{
  "id": "0b6f6c0e-6a55-4c0f-9c1b-0c5c3f3f9a51",
  "type": "booking.created",
  "created_at": "2027-03-01T15:04:05.000Z",
  "booking": {
    "id": "5f0c6b1e-2c0e-4b53-8f0a-6d1f2f3b7a10",
    "status": "confirmed",
    "title": "Intro call",
    "starts_at": "2027-03-04T17:00:00.000Z",
    "ends_at": "2027-03-04T17:30:00.000Z",
    "minutes": 30,
    "timezone": "America/Los_Angeles",
    "event_type_id": "c1a7f0a2-54a6-4c55-9b0a-0f6c1f1f2d3e",
    "guest": {
      "name": "Ada Moss",
      "email": "ada@example.com",
      "phone": null,
      "timezone": "America/New_York"
    },
    "other_guests": [],
    "answers": [
      { "question": "What would you like to talk about?", "answer": "A new website" }
    ],
    "note": null,
    "hosts": [{ "name": "Lou Park", "email": "lou@example.com" }],
    "location": { "type": "google_meet", "detail": "https://meet.google.com/abc-defg-hij" },
    "price_cents": null,
    "currency": "usd",
    "payment_status": "not_required",
    "cancelled_by": null,
    "cancelled_at": null,
    "cancellation_note": null,
    "created_at": "2027-03-01T15:04:04.000Z",
    "url": "https://www.schedulefa.st/app/bookings/5f0c6b1e-2c0e-4b53-8f0a-6d1f2f3b7a10"
  }
}`

const CHECK = `import { createHmac, timingSafeEqual } from 'node:crypto'

// "body" is exactly what arrived, before reading it as JSON.
function isFromSchedulefast(headers, body, secret) {
  const id = headers['webhook-id']
  const time = headers['webhook-timestamp']
  if (Math.abs(Date.now() / 1000 - Number(time)) > 300) return false
  const key = Buffer.from(secret.replace('whsec_', ''), 'base64')
  const ours = createHmac('sha256', key).update(\`\${id}.\${time}.\${body}\`).digest()
  return headers['webhook-signature'].split(' ').some((one) => {
    const theirs = Buffer.from(one.replace('v1,', ''), 'base64')
    return theirs.length === ours.length && timingSafeEqual(theirs, ours)
  })
}`

const Code = ({ children, label }: { children: string; label: string }) => (
  <pre tabIndex={0} aria-label={label} className="bg-muted/60 focus-ring mt-3 overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-relaxed">{children}</pre>
)

/** What webhooks send (D-175), for whoever sets up the software at the other end. Keep it true to lib/webhooks/payload.ts. */
export default function WebhooksHelpPage() {
  return (
    <GuidePage name="webhooks">
      <h1>Webhooks</h1>
      <p>
        A webhook tells your own software about a booking as it happens, so you can add guests to a customer list, post in a team chat or
        start something of your own. You need Pro or Team, and an address that your software listens on. This page is for whoever sets that up.
      </p>

      <h2>Add one</h2>
      <ol>
        <li>Open <strong>Settings → Integrations</strong>, then <Link href={WEBHOOKS_PATH}>Webhooks</Link>. On a team, an owner or administrator can.</li>
        <li>Choose <strong>Add webhook</strong>, paste the address and choose what it should hear about.</li>
        <li>Choose <strong>Send an example</strong> to check that it arrives. An example has <code>&quot;test&quot;: true</code> in it.</li>
      </ol>
      <p>The address has to start with https:// and be on the open internet.</p>

      <h2>When we send</h2>
      <ul>
        {EVENTS.map(({ event, hint }) => <li key={event}><code>{event}</code>: {hint}</li>)}
      </ul>
      <p>For a group event, you hear about each guest’s booking separately.</p>

      <h2>What we send</h2>
      <p>A POST request with JSON like this. Every kind has the same fields, and the booking is always as it is now.</p>
      <Code label="An example of what we send">{EXAMPLE}</Code>
      <ul>
        <li>Times are in UTC. <code>timezone</code> is your account’s.</li>
        <li><code>status</code> is <code>confirmed</code> or <code>cancelled</code>, and <code>cancelled_by</code> is <code>guest</code> or <code>host</code>.</li>
        <li><code>location.type</code> is <code>google_meet</code>, <code>zoom</code>, <code>video_link</code>, <code>phone</code> or <code>in_person</code>.</li>
        <li><code>payment_status</code> is <code>not_required</code>, <code>paid</code>, <code>refunded</code> or <code>refund_failed</code>.</li>
        <li>We may add fields later, so ignore any you don’t know.</li>
      </ul>

      <h2>What your software should answer</h2>
      <ul>
        <li>Answer with any status from 200 to 299 within 10 seconds. Do slow work afterwards.</li>
        <li>If it doesn’t, we try again after 5 minutes, then less and less often for about three days. If nothing has got through in three days, we turn the webhook off and email you.</li>
        <li>The same message can arrive twice. Its <code>id</code> is the same each time, so skip any you’ve had.</li>
        <li>Messages can arrive out of order. Go by the booking’s own details rather than which came last.</li>
        <li>Answer 410 to stop them for good. We don’t follow redirects.</li>
      </ul>

      <h2 id="checking" className="scroll-mt-20">Check that it’s from us</h2>
      <p>
        Anyone who finds your address could send something to it, so check the signature. Each webhook has its own signing secret, on its page
        in Settings. We sign the way <a href="https://www.standardwebhooks.com" target="_blank" rel="noreferrer">Standard Webhooks</a> describes,
        which has ready-made code for most languages. In Node.js, without any of it:
      </p>
      <Code label="Code that checks the signature">{CHECK}</Code>

      <h2>Get help</h2>
      <p>Not arriving? The webhook’s page shows the latest ones and what your software answered. If that doesn’t explain it, <Link href={SUPPORT_PATH}>contact support</Link>.</p>
    </GuidePage>
  )
}
