import 'server-only'
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPages, bookings, businesses, type WebhookEvent } from '@/db/schema'
import { siteUrl } from '@/lib/env'
import { formatAnswer } from '@/lib/booking/questions'

// What a business's own software is told about a booking (D-175). People build on these names, so they can be added to but
// never changed or taken away. The help page and Zapier's settings list them too.

export interface BookingRecord {
  id: string
  status: 'confirmed' | 'cancelled'
  title: string
  starts_at: string
  ends_at: string
  minutes: number
  /** The account's own. */
  timezone: string
  event_type_id: string | null
  guest: { name: string; email: string | null; phone: string | null; timezone: string | null }
  other_guests: string[]
  answers: { question: string; answer: string }[]
  note: string | null
  hosts: { name: string | null; email: string | null }[]
  location: { type: string; detail: string | null }
  price_cents: number | null
  currency: string
  payment_status: string
  cancelled_by: 'guest' | 'host' | null
  cancelled_at: string | null
  cancellation_note: string | null
  created_at: string
  /** Its page in the app, for whoever is signed in there. */
  url: string
}

export interface EventBody { id: string; type: WebhookEvent; created_at: string; booking: BookingRecord }

const hosts = sql<BookingRecord['hosts']>`(
  select coalesce(json_agg(json_build_object('name', p.full_name, 'email', p.email) order by b.main_booking_id nulls first, p.full_name), '[]')
  from public.bookings b join public.memberships m on m.id = b.host_membership_id join public.profiles p on p.id = m.user_id
  where coalesce(${bookings.sessionId}, ${bookings.mainBookingId}, ${bookings.id}) in (b.id, b.main_booking_id))`

type Row = { b: typeof bookings.$inferSelect; timezone: string; hosts: BookingRecord['hosts'] }

const record = ({ b, timezone, hosts }: Row): BookingRecord => ({
  id: b.id, status: b.status === 'cancelled' ? 'cancelled' : 'confirmed', title: b.title,
  starts_at: b.startsAt.toISOString(), ends_at: b.endsAt.toISOString(), minutes: Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000), timezone,
  event_type_id: b.bookingPageId,
  guest: { name: b.guestName, email: b.guestEmail, phone: b.guestPhone, timezone: b.guestTimezone }, other_guests: b.otherGuests,
  answers: b.answers.map((a) => ({ question: a.label, answer: formatAnswer(a.value) })), note: b.guestNotes,
  hosts, location: { type: b.locationType, detail: b.locationDetail },
  price_cents: b.priceCents, currency: 'usd', payment_status: b.paymentStatus,
  cancelled_by: b.status !== 'cancelled' ? null : b.cancelledBy === 'guest' ? 'guest' : 'host', cancelled_at: b.cancelledAt?.toISOString() ?? null, cancellation_note: b.cancellationNote,
  created_at: b.createdAt.toISOString(), url: `${siteUrl}/app/bookings/${b.id}`,
})

/** One guest's booking: not another host's row for it, the group event it's in, or an old coaching session (D-136). */
const oneGuests = and(isNull(bookings.mainBookingId), isNotNull(bookings.guestEmail), isNull(bookings.coachingClientId))
const rows = () => adminDb().select({ b: bookings, timezone: businesses.timezone, hosts }).from(bookings).innerJoin(businesses, eq(businesses.id, bookings.businessId))

/** A booking as it is now, or null if it's nothing to tell anyone about. */
export async function bookingRecord(id: string, status: BookingRecord['status']): Promise<{ businessId: string; record: BookingRecord } | null> {
  const [row] = await rows().where(and(eq(bookings.id, id), eq(bookings.status, status), oneGuests)).limit(1)
  return row ? { businessId: row.b.businessId, record: record(row) } : null
}

/** An account's latest bookings, each as it would arrive for this kind of event, or a made-up one if there aren't any. */
export async function latestEvents(businessId: string, event: WebhookEvent, limit: number, now = new Date()): Promise<EventBody[]> {
  const cancelled = event === 'booking.cancelled'
  const found = (await rows().where(and(eq(bookings.businessId, businessId), eq(bookings.status, cancelled ? 'cancelled' : 'confirmed'), oneGuests)).orderBy(desc(bookings.createdAt)).limit(limit)).map(record)
  return (found.length ? found : [await sampleRecord(businessId, cancelled, now)]).map((booking) => ({ id: booking.id, type: event, created_at: booking.cancelled_at ?? booking.created_at, booking }))
}

/** A made-up one, for trying things out before anyone has booked. */
export async function sampleRecord(businessId: string, cancelled: boolean, now = new Date()): Promise<BookingRecord> {
  const [[business], [page]] = await Promise.all([
    adminDb().select({ timezone: businesses.timezone }).from(businesses).where(eq(businesses.id, businessId)).limit(1),
    adminDb().select({ id: bookingPages.id, title: bookingPages.title }).from(bookingPages).where(and(eq(bookingPages.businessId, businessId), eq(bookingPages.forClientLink, false), isNull(bookingPages.archivedAt))).limit(1),
  ])
  const start = new Date(Math.ceil((now.getTime() + 2 * 86_400_000) / 3_600_000) * 3_600_000)
  const id = '00000000-0000-4000-8000-000000000000'
  return {
    id, status: cancelled ? 'cancelled' : 'confirmed', title: page?.title ?? 'Example meeting', starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 1_800_000).toISOString(), minutes: 30, timezone: business?.timezone ?? 'UTC', event_type_id: page?.id ?? null,
    guest: { name: 'Example Guest', email: 'guest@example.com', phone: '+1 555 0100', timezone: 'America/New_York' }, other_guests: ['colleague@example.com'],
    answers: [{ question: 'What would you like to talk about?', answer: 'This is an example' }], note: 'This is an example', hosts: [{ name: 'Example Host', email: 'host@example.com' }], location: { type: 'video_link', detail: 'https://example.com/meeting' },
    price_cents: null, currency: 'usd', payment_status: 'not_required', cancelled_by: cancelled ? 'guest' : null, cancelled_at: cancelled ? now.toISOString() : null, cancellation_note: cancelled ? 'This is an example' : null, created_at: now.toISOString(), url: `${siteUrl}/app/bookings/${id}`,
  }
}
