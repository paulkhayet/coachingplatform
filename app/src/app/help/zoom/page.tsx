import type { Metadata } from 'next'
import Link from 'next/link'
import { GuidePage } from '@/components/help/guide-page'
import { Button } from '@/components/ui/button'
import { INTEGRATIONS_PATH, SUPPORT_PATH } from '@/lib/settings-paths'

export const metadata: Metadata = {
  title: 'Using Zoom with schedulefa.st',
  description: 'How to connect Zoom to schedulefa.st, give each booking its own meeting link, and remove it.',
}

const ADDED_APPS = 'https://marketplace.zoom.us/user/installed'

/**
 * How to add, use and remove Zoom (D-140). Zoom's App Marketplace sends people here to add the app, and its reviewers
 * follow it step by step, so keep it true to what the app does.
 */
export default function ZoomHelpPage() {
  const open = process.env.ZOOM_OPEN === 'true'
  return (
    <GuidePage name="zoom">
      <h1>Using Zoom with schedulefa.st</h1>
      <p>
        schedulefa.st gives you a link where people book time with you. Connect Zoom, and each booking gets its own Zoom meeting, made on
        your account. The link goes to your guest with their confirmation. If the booking is moved or cancelled, so is the meeting.
      </p>
      {!open && <p className="text-muted-foreground">Connecting Zoom isn’t open to everyone yet, because Zoom has to approve our app first.</p>}
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button asChild><Link href={INTEGRATIONS_PATH}>Connect Zoom</Link></Button>
        <span className="text-sm">New here? <Link href="/">See what schedulefa.st does</Link></span>
      </div>

      <h2>What you need</h2>
      <ul>
        <li>A schedulefa.st account on Pro or Team. <Link href="/#pricing">See prices</Link></li>
        <li>A Zoom account, free or paid. Your Zoom plan’s own limits still apply, such as how long a meeting can last.</li>
      </ul>

      <h2>Connect Zoom</h2>
      <ol>
        <li>Sign in to schedulefa.st and open <strong>Settings → Integrations</strong>.</li>
        <li>Under Zoom, choose <strong>Connect Zoom</strong>.</li>
        <li>Sign in to Zoom if it asks, check what we’re asking for, and choose <strong>Allow</strong>.</li>
        <li>You’ll come back to schedulefa.st, where Zoom now says <strong>Connected</strong>.</li>
      </ol>
      <p>On a team, each person who takes bookings connects their own Zoom account.</p>

      <h2>Use it</h2>
      <ol>
        <li>Open <strong>Event types</strong>, then make a new one or edit one you have.</li>
        <li>Set <strong>Where</strong> to <strong>Zoom</strong>, and save.</li>
        <li>Share its link. When someone books, they get the Zoom link in their confirmation, and so do you.</li>
      </ol>
      <p>From then on:</p>
      <ul>
        <li><strong>To start a meeting</strong>, open the booking in schedulefa.st or the meeting in Zoom. Guests stay in the waiting room until you let them in.</li>
        <li><strong>If a booking is rescheduled</strong>, by you or your guest, the Zoom meeting moves to the new time and keeps its link.</li>
        <li><strong>If a booking is cancelled</strong>, its Zoom meeting is deleted.</li>
        <li><strong>For a group event</strong>, everyone who books the same time shares one meeting.</li>
      </ul>

      <h2>What we can see and do</h2>
      <p>We ask Zoom for four permissions, and use them only for your bookings:</p>
      <ul>
        <li><strong>Create a meeting</strong>, when someone books.</li>
        <li><strong>Update a meeting</strong>, when a booking changes time.</li>
        <li><strong>Delete a meeting</strong>, when a booking is cancelled.</li>
        <li><strong>View a user</strong>, to show which Zoom account you connected.</li>
      </ul>
      <p>
        We keep your Zoom user ID and email address, and the access Zoom gives us, which is stored encrypted. We don’t look at your other
        meetings, recordings or chats. Our <Link href="/privacy">Privacy Policy</Link> has the details.
      </p>

      <h2>Remove Zoom</h2>
      <p>You can do it from either side.</p>
      <h3>In schedulefa.st</h3>
      <ol>
        <li>Open <strong>Settings → Integrations</strong>.</li>
        <li>Under Zoom, choose <strong>Disconnect Zoom</strong>.</li>
      </ol>
      <h3>In Zoom</h3>
      <ol>
        <li>Sign in to the <a href={ADDED_APPS} target="_blank" rel="noreferrer">Zoom App Marketplace</a>.</li>
        <li>Open <strong>My library</strong>. In the older version, choose <strong>Manage</strong>, then <strong>Added Apps</strong>.</li>
        <li>Find <strong>schedulefa.st</strong> and choose <strong>Remove</strong>.</li>
      </ol>
      <h3>What happens then</h3>
      <ul>
        <li>We delete your Zoom user ID, email address and access straight away.</li>
        <li>Meetings already made stay in your Zoom account, and the links your guests have still work.</li>
        <li>If one of those bookings is moved or cancelled later, change the meeting in Zoom yourself.</li>
        <li>New bookings on event types set to Zoom won’t get a link, so set them to meet somewhere else or connect Zoom again.</li>
      </ul>

      <h2>If something isn’t right</h2>
      <h3>Zoom won’t let me add the app</h3>
      <p>If your Zoom account belongs to a company or school, its Zoom administrator may have to approve the app first.</p>
      <h3>It says “Needs reconnecting”</h3>
      <p>
        Zoom has ended our access. This happens if we haven’t used it for 90 days, or if someone took it away. Choose{' '}
        <strong>Reconnect Zoom</strong> in Settings → Integrations. Bookings still waiting for a link then get one.
      </p>
      <h3>A booking has no Zoom link</h3>
      <p>
        Check that Zoom says Connected in Settings → Integrations. If Zoom was busy when your guest booked, we keep trying and email them
        the link once it’s ready. The booking’s page tells you if you need to send a link yourself.
      </p>
      <h3>My guest can’t get in</h3>
      <p>They can’t join before you do. Start the meeting, then let them in from the waiting room.</p>

      <h2>Get help</h2>
      <p>Still stuck? <Link href={SUPPORT_PATH}>Contact support</Link> and tell us what you see.</p>
    </GuidePage>
  )
}
