import { PublicShell } from '@/components/booking/public-shell'
import { bookingIdFromToken, businessIdForBooking } from '@/lib/booking/server'

export default async function ManageBookingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = bookingIdFromToken((await params).token)
  return <PublicShell businessId={id ? await businessIdForBooking(id) : null}>{children}</PublicShell>
}
