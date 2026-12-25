import type { Metadata } from 'next'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { requireWorkspace } from '@/lib/workspace'
import { NEW_PAGE } from '../defaults'
import { BookingPageForm } from '../form'
import { createBookingPage } from '../actions'
import { paymentAccount } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { zoomForHost } from '@/lib/zoom/server'
import { canAssignHosts } from '@/lib/roles'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { coachOptions, usualHours } from '../hosts'

export const metadata: Metadata = { title: 'New event type' }

export default async function NewBookingPage() {
  const { user, business, membership } = await requireWorkspace()
  const [meet, zoom, plan] = await Promise.all([meetForHost(user), zoomForHost(user.id), workspacePlan(business.id)])
  const paymentsReady = Boolean(await paymentAccount(business.id))
  const personal = business.kind === 'personal'
  // A personal account has one host: its owner.
  const manager = canAssignHosts(membership.role) && !personal
  const options = manager ? await coachOptions(business.id) : []
  // You host by default if you take calls; otherwise the first person who does.
  const hostChoice = manager ? { options, mode: 'one' as const, hostId: options.some((o) => o.id === membership.id) ? membership.id : (options[0]?.id ?? ''), pool: [], businessName: business.name } : undefined
  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <Link href="/app/booking-pages" className="text-muted-foreground text-sm hover:underline">← Event types</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">New event type</h1>
        <p className="text-muted-foreground mt-1 text-sm">{manager ? 'Choose who hosts. Guests can book times inside their availability.' : personal ? 'Guests can book times inside your availability.' : 'You’ll be the host. Guests can book times inside your availability.'}</p>
      </div>
      <Card>
        <CardContent>
          <BookingPageForm action={createBookingPage} defaults={{ ...NEW_PAGE, locationType: meet.connected ? 'google_meet' : NEW_PAGE.locationType }} usualHours={await usualHours(user.id, membership.id)} businessSlug={business.slug} submitLabel="Create event type" paymentsReady={paymentsReady} hostChoice={hostChoice} zoomAvailable={zoom.available} meetAvailable={meet.available} connectGoogle={!hostChoice && !meet.connected} upgradeTo={plan.plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name} />
        </CardContent>
      </Card>
    </div>
  )
}
