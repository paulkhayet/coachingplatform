import type { Metadata } from 'next'
import { zapierFor } from '@/lib/api/keys'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { canConnectSoftware } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { zoomForHost } from '@/lib/zoom/server'
import { CalendarCard } from './calendar-card'
import { StripeCard } from './stripe-card'
import { WebhooksCard } from './webhooks-card'
import { ZapierCard } from './zapier-card'
import { ZoomCard } from './zoom-card'

export const metadata: Metadata = { title: 'Integrations' }

export default async function IntegrationsPage({ searchParams }: {
  searchParams: Promise<{ calendar?: string; zoom?: string; returned?: string; error?: string }>
}) {
  const [{ user, business, membership }, { calendar, zoom, returned, error }] = await Promise.all([requireWorkspace(), searchParams])
  const personal = business.kind === 'personal'
  const [zoomAccess, { plan }] = await Promise.all([zoomForHost(user), workspacePlan(business.id)])
  const upgradeTo = plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <CalendarCard userId={user.id} email={user.email} outcome={calendar} personal={personal} />
      {(zoomAccess.available || zoom) && <ZoomCard userId={user.id} outcome={zoom} available={zoomAccess.available} upgradeTo={upgradeTo} />}
      <StripeCard returned={returned} error={error} />
      {canConnectSoftware(membership.role) && zapierFor(user.email) && <ZapierCard businessId={business.id} timezone={business.timezone} upgradeTo={upgradeTo} />}
      {canConnectSoftware(membership.role) && <WebhooksCard businessId={business.id} upgradeTo={upgradeTo} />}
    </div>
  )
}
