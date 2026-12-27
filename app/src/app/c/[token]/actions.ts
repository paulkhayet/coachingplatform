'use server'

import { redirect } from 'next/navigation'
import type { GuestBookingState } from '@/app/b/[business]/[page]/actions'
import { clientLink, clientLinkIdFromToken } from '@/lib/booking/client-links'
import { REASONS, readGuestForm } from '@/lib/booking/guest-form'
import { bookCall, clientLinkPage, type BookResult } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'

/** Books one session with a client link (D-137). The signed token is the only credential, and says who it's for. */
export async function bookWithClientLink(token: string, _prev: GuestBookingState, formData: FormData): Promise<GuestBookingState> {
  const id = clientLinkIdFromToken(token)
  const link = id && await clientLink(id)
  if (!link) return { message: 'This link isn’t valid.' }
  // Reloads the page, which says so and why.
  if (link.endedAt || !link.left) return { message: REASONS.sessions, taken: true }
  const pub = await clientLinkPage(link)
  if (!pub) return { message: 'This can’t be booked right now.', taken: true }

  const { values, errors, guest, answers, others } = readGuestForm(pub, formData, { name: link.guestName, email: link.guestEmail })
  if (!guest) return { errors, message: errors.start ?? errors.website, values }

  let result: BookResult
  try {
    if (!(await allow('bookingsPerClientLink', link.id))) return { message: 'There have been a lot of bookings with this link today. Please try again tomorrow.', values }
    for (const other of others) if (!(await allow('bookingsPerEmail', other))) return { errors: { others: `We can’t invite ${other} to any more bookings today. Book without them and tell them the time yourself.` }, values }
    result = await bookCall(pub, guest, { answers, others, clientLinkId: link.id })
  } catch (error) {
    console.error('Booking with a client link failed', error)
    return { message: 'Something went wrong with your booking. Please try again.', values }
  }
  if (!result.ok) return { message: REASONS[result.reason], taken: result.reason === 'taken' || result.reason === 'sessions', values }
  // Back to the same page, ready for the next one.
  redirect(`/c/${token}?booked=${result.bookingId}`)
}
