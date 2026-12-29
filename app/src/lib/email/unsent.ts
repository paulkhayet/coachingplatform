import 'server-only'
import { adminDb } from '@/db/server'
import { unsentEmails, type Booking } from '@/db/schema'
import type { EmailMessage } from '@/lib/booking/emails'
import { report } from '@/lib/report'

// Emails about a booking that couldn't be sent (D-123): Resend was down, or our plan's limit was reached. They're
// kept here, and the 15-minute job sends them (sendUnsentEmails).

/**
 * What an email says about its booking, as far as it can go out of date. Someone it changes for is emailed again,
 * or changed it themselves, so an older email that's still waiting would only confuse them.
 */
export const bookingState = (b: Booking) => (b.status === 'cancelled' || b.status === 'expired'
  ? b.status
  : [b.status, b.startsAt.toISOString(), b.hostMembershipId, b.locationDetail ? 'has its link' : 'no link yet'].join(' '))

/** `key` is the email's idempotency key. Never throws. */
export async function keepUnsent(to: string, message: EmailMessage, { key, replyTo, booking }: { key: string; replyTo?: string | null; booking: Booking }) {
  try {
    await adminDb().insert(unsentEmails).values({ key, businessId: booking.businessId, bookingId: booking.id, bookingState: bookingState(booking), recipient: to, replyTo, message }).onConflictDoNothing()
  } catch (error) {
    report('Keeping an unsent email failed', error)
  }
}
