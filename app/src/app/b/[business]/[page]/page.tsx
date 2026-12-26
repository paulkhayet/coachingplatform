import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { workspacePlan } from '@/lib/billing/server'
import { forwardOldLink } from '@/lib/booking/forward'
import { prefillFrom } from '@/lib/booking/prefill'
import { eventPreview } from '@/lib/booking/preview'
import { findPublicPage, releaseHold, turnedOffPage } from '@/lib/booking/server'
import { getUser } from '@/lib/workspace'
import { TurnedOff } from './turned-off'
import { BookingPageView } from './view'

// Times change as people book, so never cache this page.
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ business: string; page: string }> }): Promise<Metadata> {
  const { business, page } = await params
  const pub = await findPublicPage(business, page)
  return pub ? eventPreview(pub, (await workspacePlan(pub.business.id)).limits.hideBranding) : { title: 'Not found' }
}

export default async function PublicBookingPage({ params, searchParams }: { params: Promise<{ business: string; page: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ business, page }, query] = await Promise.all([params, searchParams])
  const { payment, hold } = query
  const pub = await findPublicPage(business, page)
  if (!pub) {
    await forwardOldLink(business, page, query)
    const user = await getUser()
    const off = user && await turnedOffPage(business, page, user.id)
    if (off) return <TurnedOff page={off} />
    notFound()
  }
  // Back from Stripe without paying: free the held time straight away.
  if (payment === 'cancelled' && typeof hold === 'string' && /^[0-9a-f-]{36}$/.test(hold)) await releaseHold(hold)
  return <BookingPageView pub={pub} paymentCancelled={payment === 'cancelled'} prefill={prefillFrom(query)} />
}
