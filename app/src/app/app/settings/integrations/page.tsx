import type { Metadata } from 'next'
import { requireWorkspace } from '@/lib/workspace'
import { zoomForHost } from '@/lib/zoom/server'
import { CalendarCard } from './calendar-card'
import { StripeCard } from './stripe-card'
import { ZoomCard } from './zoom-card'

export const metadata: Metadata = { title: 'Integrations' }

export default async function IntegrationsPage({ searchParams }: {
  searchParams: Promise<{ calendar?: string; zoom?: string; returned?: string; error?: string }>
}) {
  const [{ user, business }, { calendar, zoom, returned, error }] = await Promise.all([requireWorkspace(), searchParams])
  const offersZoom = (await zoomForHost(user.id)).available
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <CalendarCard userId={user.id} email={user.email} outcome={calendar} personal={business.kind === 'personal'} />
      {(offersZoom || zoom) && <ZoomCard userId={user.id} outcome={zoom} />}
      <StripeCard returned={returned} error={error} />
    </div>
  )
}
