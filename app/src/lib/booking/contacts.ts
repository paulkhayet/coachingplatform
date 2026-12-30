import 'server-only'
import type { BookingStatus } from '@/db/schema'
import { createClient } from '@/lib/supabase/server'
import { guestFilter } from './search'

// Contacts (D-169): everyone who has booked with a business, told apart by email address. They come straight from its
// bookings, as the signed-in person, so nobody sees a contact unless they can see a booking of theirs.

export interface Contact {
  /** Their latest booking's id, which stands for them in a link. Any booking of theirs would do. */
  id: string
  name: string
  email: string
  phone: string | null
  /** How many bookings they've had, not counting cancelled ones. */
  booked: number
  nextAt: Date | null
  lastAt: Date | null
}

type Row = { id: string; guest_name: string; guest_email: string; guest_phone: string | null; booked: number; next_at: string | null; last_at: string | null }
const at = (iso: string | null) => (iso ? new Date(iso) : null)

export const CONTACTS_PAGE = 25

/** One page of contacts, whoever booked last first, and how many there are. Null if they couldn't be read. */
export async function contactsOf(businessId: string, words: string[], page: number): Promise<{ contacts: Contact[]; total: number } | null> {
  const from = (page - 1) * CONTACTS_PAGE
  const all = (await createClient()).rpc('contacts', { p_business: businessId }, { count: 'exact' })
  const { data, count, error } = await words.reduce((found, word) => found.or(guestFilter(word)), all)
    .order('latest_at', { ascending: false }).order('guest_email').range(from, from + CONTACTS_PAGE - 1)
  // Past the last page there's nothing to give, which it calls an error.
  if (error) return error.code === 'PGRST103' ? { contacts: [], total: count ?? 0 } : null
  return { contacts: ((data ?? []) as Row[]).map((r) => ({ id: r.id, name: r.guest_name, email: r.guest_email, phone: r.guest_phone, booked: r.booked, nextAt: at(r.next_at), lastAt: at(r.last_at) })), total: count ?? 0 }
}

export interface ContactBooking {
  id: string
  business_id: string
  booking_page_id: string | null
  title: string
  starts_at: string
  ends_at: string
  created_at: string
  status: BookingStatus
  needs_approval: boolean
  approved_at: string | null
  hold_expires_at: string | null
  cancelled_by: 'guest' | 'business' | null
  no_show_at: string | null
  guest_name: string
  guest_email: string
  guest_phone: string | null
  guest_timezone: string | null
  host_membership_id: string
  payment_status: string
  price_cents: number | null
}

/** More than anyone reads, and few enough to load at once. */
export const MOST_BOOKINGS = 200

/** Everything someone has booked with this business, latest first, going by one of their bookings. Empty if there's nobody. */
export async function contactBookings(businessId: string, bookingId: string): Promise<ContactBooking[] | null> {
  const { data, error } = await (await createClient()).rpc('contact_bookings', { p_booking: bookingId })
    .select('id, business_id, booking_page_id, title, starts_at, ends_at, created_at, status, needs_approval, approved_at, hold_expires_at, cancelled_by, no_show_at, guest_name, guest_email, guest_phone, guest_timezone, host_membership_id, payment_status, price_cents')
    .eq('business_id', businessId).order('starts_at', { ascending: false }).order('id').limit(MOST_BOOKINGS)
  return error ? null : (data as unknown as ContactBooking[])
}

/** Their details as they last gave them. */
export function latestDetails(all: ContactBooking[]) {
  const byWhen = all.toSorted((a, b) => b.created_at.localeCompare(a.created_at))
  return { id: byWhen[0].id, name: byWhen[0].guest_name, email: byWhen[0].guest_email.toLowerCase(), phone: byWhen.find((b) => b.guest_phone)?.guest_phone ?? null, timezone: byWhen.find((b) => b.guest_timezone)?.guest_timezone ?? null, since: byWhen[byWhen.length - 1].created_at }
}
