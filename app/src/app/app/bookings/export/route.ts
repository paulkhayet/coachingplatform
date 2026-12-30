import { NextResponse } from 'next/server'
import { bookingRows, type ExportRow } from '@/lib/booking/export'
import { csv } from '@/lib/csv'
import { report } from '@/lib/report'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'

const COLUMNS = 'title, starts_at, ends_at, created_at, status, needs_approval, approved_at, cancelled_by, no_show_at, cancellation_note, guest_name, guest_email, guest_phone, other_guests, guest_notes, guest_timezone, answers, location_detail, price_cents, payment_status'
/** The most rows Supabase returns at once. */
const BATCH = 1000

/** Every booking on the current account, as a spreadsheet (D-084). Row-level security limits it to what this person can already see. */
export async function GET() {
  const { business } = await requireWorkspace()
  const supabase = await createClient()
  const all: ExportRow[] = []
  for (let batch: ExportRow[] | null = null; !batch || batch.length === BATCH; all.push(...batch)) {
    // Guests of a group event have a row each, so the session's own row would only repeat them (D-102).
    const { data, error } = await supabase.from('bookings').select(COLUMNS)
      .eq('business_id', business.id).is('main_booking_id', null).is('places', null).in('status', ['confirmed', 'cancelled'])
      .order('starts_at').order('id').range(all.length, all.length + BATCH - 1).returns<ExportRow[]>()
    if (error) {
      report('Exporting bookings failed', error)
      return new NextResponse('We couldn’t prepare your bookings. Go back and try again.', { status: 500 })
    }
    batch = data
  }
  // The mark at the start tells Excel the file is UTF-8, so accented names come out right.
  return new NextResponse(`\uFEFF${csv(bookingRows(all, business.timezone))}`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="bookings_${business.slug}.csv"`,
      'cache-control': 'private, no-store',
    },
  })
}
