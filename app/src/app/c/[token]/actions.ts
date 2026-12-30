'use server'

import { redirect } from 'next/navigation'
import type { GuestBookingState } from '@/app/b/[business]/[page]/actions'
import { clientLink, clientLinkIdFromToken, isOver } from '@/lib/booking/client-links'
import { REASONS, readCode, readGuestForm } from '@/lib/booking/guest-form'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { bookCall, clientLinkPage, type BookResult } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'

/** Books one session with a client link (D-137). The signed token is the only credential, and says who it's for. */
export async function bookWithClientLink(token: string, _prev: GuestBookingState, formData: FormData): Promise<GuestBookingState> {
  const id = clientLinkIdFromToken(token)
  const link = id && await clientLink(id)
  if (!link || link.oneOff) return { message: 'This link isn’t valid.' }
  // Reloads the page, which says so and why.
  if (link.endedAt || link.left === 0 || isOver(link)) return { message: REASONS.sessions, taken: true }
  const pub = await clientLinkPage(link)
  if (!pub) return { message: 'This can’t be booked right now.', taken: true }

  const { values, errors, guest, answers, others } = readGuestForm(pub, formData, { known: { name: link.guestName, email: link.guestEmail } })
  const lengths = lengthOptions(pub.page)
  const length = lengths.length === 1 ? lengths[0] : lengths.find((o) => String(o.minutes) === formData.get('minutes'))
  if (!length) return { message: 'That length isn’t offered any more. Please choose again.', taken: true, values }
  const { discount, error: badCode } = await readCode(pub, formData, length.priceCents)
  if (badCode) errors.code = badCode
  if (!guest || badCode) return { errors, message: errors.start ?? errors.website, values }

  let result: BookResult
  try {
    if (!(await allow('bookingsPerClientLink', link.id))) return { message: 'There have been a lot of bookings with this link today. Please try again tomorrow.', values }
    for (const other of others) if (!(await allow('bookingsPerEmail', other))) return { errors: { others: `We can’t invite ${other} to any more bookings today. Book without them and tell them the time yourself.` }, values }
    result = await bookCall({ ...pub, page: pageForLength(pub.page, length) }, guest, { answers, others, clientLinkId: link.id, discount })
  } catch (error) {
    report('Booking with a client link failed', error)
    return { message: 'Something went wrong with your booking. Please try again.', values }
  }
  if (!result.ok && result.reason === 'code') return { errors: { code: REASONS.code }, values }
  if (!result.ok) return { message: REASONS[result.reason], taken: result.reason === 'taken' || result.reason === 'sessions', values }
  // If there's something to pay, Stripe sends them on. Either way they're back on the same page, ready for the next one.
  redirect(result.checkoutUrl ?? `/c/${token}?booked=${result.bookingId}`)
}
