import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { workspacePlan } from '@/lib/billing/server'
import { eventPreview } from '@/lib/booking/preview'
import { findPublicPage, releaseHold } from '@/lib/booking/server'
import { BookingPageView } from './view'

// Times change as people book, so never cache this page.
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ business: string; page: string }> }): Promise<Metadata> {
  const { business, page } = await params
  const pub = await findPublicPage(business, page)
  return pub ? eventPreview(pub, (await workspacePlan(pub.business.id)).limits.hideBranding) : { title: 'Not found' }
}

export default async function PublicBookingPage({ params, searchParams }: { params: Promise<{ business: string; page: string }>; searchParams: Promise<{ payment?: string; hold?: string }> }) {
  const [{ business, page }, { payment, hold }] = await Promise.all([params, searchParams])
  const pub = await findPublicPage(business, page)
  if (!pub) notFound()
  // Back from Stripe without paying: free the held time straight away.
  if (payment === 'cancelled' && hold && /^[0-9a-f-]{36}$/.test(hold)) await releaseHold(hold)
  return <BookingPageView pub={pub} paymentCancelled={payment === 'cancelled'} />
}
