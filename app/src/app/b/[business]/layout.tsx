import type { Metadata } from 'next'
import { PublicShell } from '@/components/booking/public-shell'
import { businessIdForSlug } from '@/lib/booking/server'

// People share their link with whoever they want to. Search engines aren't told about it (D-097).
export const metadata: Metadata = { robots: { index: false } }

export default async function PublicBookingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ business: string }> }) {
  return <PublicShell businessId={await businessIdForSlug((await params).business)}>{children}</PublicShell>
}
