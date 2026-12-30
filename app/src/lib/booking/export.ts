import type { BookingAnswer } from '@/db/schema'
import { formatAnswer } from './questions'

/** What the bookings download reads for each booking. */
export interface ExportRow {
  title: string
  starts_at: string
  ends_at: string
  created_at: string
  status: string
  /** It began as a request (D-105), and when the host said yes, if they did. */
  needs_approval?: boolean
  approved_at?: string | null
  cancelled_by: 'guest' | 'business' | null
  /** Their host says they never came (D-158). */
  no_show_at?: string | null
  cancellation_note: string | null
  guest_name: string
  guest_email: string | null
  guest_phone: string | null
  other_guests: string[]
  guest_notes: string | null
  guest_timezone: string | null
  answers: BookingAnswer[]
  location_detail: string | null
  price_cents: number | null
  payment_status: string
}

/** Bookings as spreadsheet rows, headings first (D-084). Days and times sort correctly as plain text. */
export function bookingRows(bookings: ExportRow[], timeZone: string): (string | null)[][] {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return [
    ['Date', 'Start', 'End', 'Minutes', 'Time zone', 'Event type', 'Guest', 'Guest email', 'Guest phone', 'Also invited', 'Guest time zone', 'Status', 'Cancellation message', 'Where', 'Answers', 'Note from guest', 'Price (USD)', 'Payment', 'Booked on'],
    ...bookings.map((b) => {
      const start = new Date(b.starts_at)
      return [
        day.format(start), time.format(start), time.format(new Date(b.ends_at)), String(Math.round((new Date(b.ends_at).getTime() - start.getTime()) / 60_000)), timeZone, b.title, b.guest_name, b.guest_email, b.guest_phone, b.other_guests.join(', ') || null, b.guest_timezone,
        b.status !== 'cancelled' ? (b.no_show_at ? 'No-show' : 'Confirmed') : b.needs_approval && !b.approved_at ? (b.cancelled_by === 'guest' ? 'Request taken back' : 'Request declined') : b.cancelled_by === 'guest' ? 'Cancelled by the guest' : 'Cancelled by the host', b.cancellation_note,
        b.location_detail, (b.answers ?? []).map((a) => `${a.label}: ${formatAnswer(a.value)}`).join('\n'), b.guest_notes,
        b.price_cents === null ? null : (b.price_cents / 100).toFixed(2), b.payment_status === 'not_required' ? null : b.payment_status.replace('_', ' '), day.format(new Date(b.created_at)),
      ]
    }),
  ]
}
