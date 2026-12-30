import type { Metadata } from 'next'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { PageHeader } from '@/components/ui/page-header'
import { requireWorkspace } from '@/lib/workspace'
import { NEW_PAGE } from '../defaults'
import { BookingPageForm } from '../form'
import { createBookingPage } from '../actions'
import { paymentAccount } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { zoomForHost } from '@/lib/zoom/server'
import { PRO, TEAM } from '@/lib/billing/plans'
import { pagesInTheWay, workspacePlan } from '@/lib/billing/server'
import { groupsToChoose } from '../../team/groups/data'
import { typeAccess } from '../access'
import { swapsWith, usualHours } from '../hosts'
import { LimitText } from '../limit-text'
import { senderLook } from '../look'

export const metadata: Metadata = { title: 'New event type' }

export default async function NewBookingPage() {
  const { user, business, membership } = await requireWorkspace()
  const [meet, zoom, plan, inTheWay] = await Promise.all([meetForHost(user), zoomForHost(user), workspacePlan(business.id), pagesInTheWay(business.id)])
  const swaps = Boolean(swapsWith(inTheWay, membership))
  const paymentsReady = Boolean(await paymentAccount(business.id))
  const personal = business.kind === 'personal'
  const access = await typeAccess({ business, membership })
  const choice = await access.hosts()
  // You host by default if you take calls; otherwise the first person who does.
  const hostChoice = choice ? { ...choice, ...(access.manages ? {} : { me: membership.id }), mode: 'one' as const, hostId: choice.options.some((o) => o.id === membership.id) ? membership.id : (choice.options[0]?.id ?? ''), people: [], guestPicks: false, businessName: business.name } : undefined
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New event type" back={{ href: '/app/booking-pages', label: 'Event types' }}>
        {choice ? 'Choose who hosts. Guests can book times inside their availability.' : personal ? 'Guests can book times inside your availability.' : 'You’ll be the host. Guests can book times inside your availability.'}
      </PageHeader>
      {inTheWay && (
        <Alert variant="warning">
          <AlertTitle>Guests won’t be able to book this one yet</AlertTitle>
          <AlertDescription><p><LimitText titles={inTheWay.map((o) => o.title)} swaps={swaps} plan={personal ? PRO.name : TEAM.name} owner={membership.role === 'owner'} /> {swaps ? 'Create it first, then turn it on when you’re ready.' : 'You can still create it now, turned off.'}</p></AlertDescription>
        </Alert>
      )}
      <BookingPageForm action={createBookingPage} defaults={{ ...NEW_PAGE, locationType: meet.connected ? 'google_meet' : NEW_PAGE.locationType }} usualHours={await usualHours(user.id, membership.id)} look={await senderLook({ business, user })} hostName={user.fullName} businessSlug={business.slug} groups={{ options: groupsToChoose(access.groups, { manages: access.manages, membershipId: membership.id }), current: '' }} submitLabel={<span>Create<span className="max-sm:sr-only"> event type</span></span>} paymentsReady={paymentsReady} hostChoice={hostChoice} zoomAvailable={zoom.available} meetAvailable={meet.available} connectGoogle={!meet.connected} connectZoom={!zoom.connected} status="new" full={Boolean(inTheWay)} upgradeTo={plan.plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name} />
    </div>
  )
}
