import { PublicShell } from '@/components/booking/public-shell'
import { businessIdForSlug } from '@/lib/booking/server'

export default async function PublicBookingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ business: string }> }) {
  return <PublicShell businessId={await businessIdForSlug((await params).business)}>{children}</PublicShell>
}
