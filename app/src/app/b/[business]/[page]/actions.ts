'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import type { FieldErrors } from '@/lib/validation'
import { REASONS, readCode, readGuestForm } from '@/lib/booking/guest-form'
import { BOOKED_COOKIE, bookCall, bookingView, clientLinkPage, findPublicPage, guestToken, manageUrl, movedLink, type PublicPage } from '@/lib/booking/server'
import { clientLink, clientLinkIdFromToken, isOver } from '@/lib/booking/client-links'
import type { BookedInfo, RequestInfo } from '@/components/booking/booked-details'
import { personFrom } from '@/lib/booking/hosting'
import { parseAfterLinks, type AfterLink } from '@/lib/booking/after-booking'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { answersBooked, carriedTo } from '@/lib/booking/routing-forms'
import { findCode } from '@/lib/booking/discount-codes'
import type { AppliedCode } from '@/lib/booking/discounts'
import { cancelOnlyFor, type CancelOnly } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { countVisit } from '@/lib/booking/visits'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { inBackground, report } from '@/lib/report'
import { visitorId } from '@/lib/workspace'

export interface GuestBookingState {
  errors?: FieldErrors
  message?: string
  /** Set when the chosen time is gone, so the picker can refresh. */
  taken?: boolean
  /** What the guest typed, so the form can refill itself after an error (React resets forms on submit). */
  values?: Record<string, string | string[]>
  /** Set once they're booked on a page inside another website (D-096), which shows the confirmation itself. */
  booked?: { id: string; booking: BookedInfo; email: string; hostName: string; token: string; manageUrl?: string; cancelOnly?: CancelOnly; /** The host's own links, or the page to go on to (D-162). */ links?: AfterLink[]; next?: string; /** Only a request so far (D-105). */ request?: RequestInfo }
  /** The same, when they still have to pay: Stripe's page only opens on its own. */
  payUrl?: string
  payPrice?: string
}

/** What a code takes off (D-171), so the guest sees the new price before they go on to pay. Booking checks it again. */
export async function checkCode(businessId: string, typed: string): Promise<AppliedCode | { problem: string }> {
  const address = visitorAddress(await headers())
  if (address && !(await allow('codesPerAddress', address))) return { problem: 'That’s a lot of codes. Please try again in an hour' }
  if (!z.uuid().safeParse(businessId).success || typeof typed !== 'string' || !typed.trim()) return { problem: 'Enter a code' }
  const code = await findCode(businessId, typed)
  if ('problem' in code) return code
  const { found } = code
  return { code: found.code, percentOff: found.percentOff, amountOffCents: found.amountOffCents }
}

const tooMany = {
  address: 'There have been a lot of bookings from your network in the last hour. Please try again later.',
  email: 'That email address has made a lot of bookings today. Please try again tomorrow.',
  page: 'This page is getting a lot of bookings right now. Please try again in an hour.',
  others: 'We can’t invite any more people from here today. Book without them and tell them the time yourself.',
}

/** Which limit this attempt goes over, if any (D-079). Someone over their own limit doesn't use up the page's. */
async function overLimit(email: string, pageId: string, others: string[]): Promise<keyof typeof tooMany | null> {
  const address = visitorAddress(await headers())
  if (address && !(await allow('bookingsPerAddress', address))) return 'address'
  if (!(await allow('bookingsPerEmail', email))) return 'email'
  if (!(await allow('bookingsPerPage', pageId))) return 'page'
  if (others.length) {
    if (address && !(await allow('othersPerAddress', address, undefined, others.length))) return 'others'
    if (!(await allow('othersPerPage', pageId, undefined, others.length))) return 'others'
    for (const other of others) if (!(await allow('bookingsPerEmail', other))) return 'others'
  }
  return null
}

/**
 * Books a one-off meeting (D-167), for whoever has its link. The signed token is all it takes to open it, and it can only be
 * used once, so it has the same limits as a public page.
 */
export async function bookOneOff(token: string, _prev: GuestBookingState, formData: FormData): Promise<GuestBookingState> {
  const id = clientLinkIdFromToken(token)
  const link = id && await clientLink(id)
  if (!link || !link.oneOff) return { message: 'This link isn’t valid.' }
  // Reloads the page, which says why.
  if (link.endedAt || link.left === 0 || isOver(link)) return { message: ONE_OFF_GONE, taken: true }
  const pub = await clientLinkPage(link)
  return pub ? book(pub, formData, { oneOff: link.id }) : { message: 'This can’t be booked right now.', taken: true }
}

export async function bookAction(businessSlug: string, pageSlug: string, embedded: boolean, _prev: GuestBookingState, formData: FormData): Promise<GuestBookingState> {
  // Its link may have been changed while this guest had the page open (D-099).
  const moved = await movedLink(businessSlug, pageSlug)
  const pub = await findPublicPage(moved?.business ?? businessSlug, moved?.page ?? pageSlug)
  return pub ? book(pub, formData, { embedded }) : { message: 'This booking page isn’t available any more.' }
}

const ONE_OFF_GONE = 'Someone has just booked this meeting.'

/** What both have in common, once it's known what's being booked. */
async function book(pub: PublicPage, formData: FormData, { embedded = false, oneOff }: { embedded?: boolean; /** The one-off link they're using. */ oneOff?: string }): Promise<GuestBookingState> {
  // Who they chose to meet, where they can (D-150). Nobody means whoever's free.
  const wanted = String(formData.get('with') ?? '')
  const person = pub.page.guestPicks ? personFrom(wanted, pub.hosts) : undefined
  // What they answered on the form that sent them here (D-165), and who it chose for them.
  const carried = await carriedTo(pub, String(formData.get('form') ?? ''))
  const { values, errors, guest, answers, others } = readGuestForm(pub, formData, { person: carried?.host ?? person })
  if (wanted && !person) return { message: 'You can’t choose that person any more. Please choose again.', taken: true, values }

  // Where guests choose how long, they get one of the host's choices and nothing else (D-100).
  const lengths = lengthOptions(pub.page)
  const length = lengths.length === 1 ? lengths[0] : lengths.find((o) => String(o.minutes) === formData.get('minutes'))
  if (!length) return { message: 'That length isn’t offered any more. Please choose again.', taken: true, values }

  const { discount, error: badCode } = await readCode(pub, formData, length.priceCents)
  if (badCode) errors.code = badCode
  if (!guest || badCode) return { errors, values }

  let result: Awaited<ReturnType<typeof bookCall>>
  try {
    const over = await overLimit(guest.email, pub.page.id, others)
    if (over) return { message: tooMany[over], values }
    result = await bookCall({ ...pub, page: pageForLength(pub.page, length) }, guest, { answers: [...carried?.answers ?? [], ...answers], others, host: carried?.host?.id ?? person?.id, routed: carried?.host && { token: carried.token }, clientLinkId: oneOff, oneOff: Boolean(oneOff), discount })
  } catch (error) {
    report('Booking failed', error)
    return { message: 'Something went wrong with your booking. Please try again.', values }
  }
  if (!result.ok && result.reason === 'code') return { errors: { code: REASONS.code }, values }
  if (!result.ok) return { message: result.reason === 'sessions' ? ONE_OFF_GONE : REASONS[result.reason], taken: result.reason === 'taken' || result.reason === 'sessions', values }
  if (carried) await answersBooked(carried.id, result.bookingId).catch((error) => report('Linking a form’s answers to a booking failed', error))
  // For Analytics (D-146). A booking is fine without it, so nobody waits for it and it can't stop one.
  const visitor = { headers: await headers() }
  if (!oneOff) inBackground('Counting a booked visit failed', visitorId().then((userId) => countVisit({ businessId: pub.business.id, pageId: pub.page.id, bookingId: result.bookingId }, { ...visitor, userId })))
  const confirmation = `${bookingPath(pub.business.slug, pub.page.slug)}/booked/${result.bookingId}`
  // Only this browser gets to see the details there (D-079). Everyone else has to have the email.
  const token = guestToken(result.bookingId)
  // Inside another website, browsers drop our cookies and only the embedded page itself may be shown (D-096).
  if (embedded) {
    if (result.checkoutUrl) return { payUrl: result.checkoutUrl, payPrice: formatCents(result.priceCents ?? 0) }
    const view = await bookingView(result.bookingId)
    if (view && token) {
      const { title, startsAt, endsAt, guestTimezone, locationType, locationDetail, guestInvite, status, holdExpiresAt, priceCents } = view.booking
      const request = status === 'requested' && holdExpiresAt ? { answerBy: holdExpiresAt, price: priceCents ? formatCents(priceCents) : undefined } : undefined
      return { booked: { id: result.bookingId, booking: { title, startsAt, endsAt, guestTimezone, locationType, locationDetail: request ? null : locationDetail, guestInvite }, request, email: guest.email, hostName: view.hostName, token, manageUrl: manageUrl(result.bookingId), cancelOnly: cancelOnlyFor(view.booking), links: parseAfterLinks(pub.page.afterLinks), next: request ? undefined : pub.page.afterUrl ?? undefined } }
    }
  }
  if (token) (await cookies()).set(BOOKED_COOKIE, token, { path: confirmation, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 24 * 3600 })
  // Paid calls go to Stripe Checkout; free calls straight to the confirmation, or the host's own page (D-162). A request isn't a booking yet.
  const asked = pub.page.needsApproval && !pub.page.places
  redirect(result.checkoutUrl ?? (asked ? null : pub.page.afterUrl) ?? confirmation)
}
