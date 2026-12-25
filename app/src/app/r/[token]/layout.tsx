import { PublicShell } from '@/components/booking/public-shell'
import { businessIdForBooking, requestFromLink } from '@/lib/booking/server'

export default async function RequestLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const found = await requestFromLink((await params).token)
  return <PublicShell businessId={found && (await businessIdForBooking(found.booking.id))}>{children}</PublicShell>
}
