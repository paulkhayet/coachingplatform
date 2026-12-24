import { bookingIdFromToken, guestCalendarFile } from '@/lib/booking/server'

export const dynamic = 'force-dynamic'

/** The guest's booking as a calendar file (D-087), for Apple Calendar and anything else that opens one. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = bookingIdFromToken((await params).token)
  const file = id ? await guestCalendarFile(id) : null
  if (!file) return new Response('Not found', { status: 404 })
  return new Response(file, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="booking.ics"', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } })
}
