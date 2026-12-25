import { and, eq, gt, inArray, isNull, lte, or } from 'drizzle-orm'
import { bookings } from '@/db/schema'

// Which bookings take up their time, wherever that's asked.

/** These hold the time only until hold_expires_at: a guest is paying, or their host is deciding (D-105). */
const HELD = ['pending_payment', 'requested'] as const

/** A booking that takes up its time: confirmed, or held while the guest pays or the host decides. */
export const holding = (now: Date) => or(eq(bookings.status, 'confirmed'), and(inArray(bookings.status, HELD), gt(bookings.holdExpiresAt, now)))

/**
 * Times nobody paid for, or answered, before their hold ran out. The database still keeps them until they're marked
 * expired, so do that before giving the time to someone else. A group session ends by itself with its last place (D-102).
 */
export const lapsed = (now: Date) => and(inArray(bookings.status, HELD), lte(bookings.holdExpiresAt, now), isNull(bookings.places))
