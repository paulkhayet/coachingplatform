import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { workspacePlan } from '@/lib/billing/server'
import { forwardOldLink } from '@/lib/booking/forward'
import { hostPreview } from '@/lib/booking/preview'
import { listPublicPages } from '@/lib/booking/server'
import { BookingListing } from './listing'

export async function generateMetadata({ params }: { params: Promise<{ business: string }> }): Promise<Metadata> {
  const found = await listPublicPages((await params).business)
  return found ? hostPreview(found.business, (await workspacePlan(found.business.id)).limits.hideBranding) : { title: 'Not found' }
}

export default async function BusinessBookingIndex({ params, searchParams }: { params: Promise<{ business: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ business }, query] = await Promise.all([params, searchParams])
  const found = await listPublicPages(business)
  if (!found) {
    await forwardOldLink(business, undefined, query)
    notFound()
  }
  return <BookingListing found={found} query={query} />
}
