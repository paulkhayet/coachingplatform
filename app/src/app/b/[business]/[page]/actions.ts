'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { parseQuestions, readAnswers } from '@/lib/booking/questions'
import { BOOKED_COOKIE, bookCall, bookingView, findPublicPage, guestToken, manageUrl, movedLink } from '@/lib/booking/server'
import type { BookedInfo, RequestInfo } from '@/components/booking/booked-details'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { cancelOnlyFor, type CancelOnly } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { hasWebAddress, readOthers } from '@/lib/booking/others'
import { allow, visitorAddress } from '@/lib/rate-limit'

export interface GuestBookingState {
  errors?: FieldErrors
  message?: string
  /** Set when the chosen time is gone, so the picker can refresh. */
  taken?: boolean
  /** What the guest typed, so the form can refill itself after an error (React resets forms on submit). */
  values?: Record<string, string | string[]>
  /** Set once they're booked on a page inside another website (D-096), which shows the confirmation itself. */
  booked?: { booking: BookedInfo; email: string; hostName: string; token: string; manageUrl?: string; cancelOnly?: CancelOnly; /** Only a request so far (D-105). */ request?: RequestInfo }
  /** The same, when they still have to pay: Stripe's page only opens on its own. */
  payUrl?: string
}

const reasons = {
  taken: 'Sorry, that time was just taken or is no longer available. Please choose another.',
  limit: 'You already have the most upcoming bookings one person can have here.',
  calendar: 'We can’t confirm times right now. Please try again in a few minutes.',
  payments: 'This can’t be booked online right now. Please contact the host.',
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

export async function bookAction(businessSlug: string, pageSlug: string, embedded: boolean, _prev: GuestBookingState, formData: FormData): Promise<GuestBookingState> {
  // Its link may have been changed while this guest had the page open (D-099).
  const moved = await movedLink(businessSlug, pageSlug)
  const pub = await findPublicPage(moved?.business ?? businessSlug, moved?.page ?? pageSlug)
  if (!pub) return { message: 'This booking page isn’t available any more.' }
  // Phone calls need a number to call (D-091).
  const byPhone = pub.page.locationType === 'phone'
  const values: Record<string, string | string[]> = {}
  for (const key of new Set(formData.keys())) {
    if (key === 'name' || key === 'email' || key === 'phone' || key === 'notes' || key === 'others') values[key] = String(formData.get(key) ?? '')
    else if (key.startsWith('q_')) values[key] = formData.getAll(key).map(String)
  }
  const parsed = guestBookingSchema.safeParse({
    start: formData.get('start'),
    name: formData.get('name') ?? '',
    email: formData.get('email') ?? '',
    phone: byPhone ? (formData.get('phone') ?? '') : '',
    // Only pages that offer the note accept one (D-064).
    notes: pub.page.askNotes ? (formData.get('notes') ?? '') : '',
    timezone: formData.get('timezone') ?? '',
    website: formData.get('website') ?? '',
  })
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  if (byPhone && !values.phone) errors.phone = 'Enter your phone number'

  // People they're bringing, if the host lets them (D-101).
  const others = pub.page.allowOthers && !pub.page.places ? readOthers(String(formData.get('others') ?? ''), [String(values.email ?? ''), pub.hostEmail]) : { emails: [] }
  if (others.error) errors.others = others.error
  else if (others.emails.length && hasWebAddress(String(values.name ?? ''))) errors.name = 'Enter your name without a web address, because the people you bring will see it'

  // Where guests choose how long, they get one of the host's choices and nothing else (D-100).
  const lengths = lengthOptions(pub.page)
  const length = lengths.length === 1 ? lengths[0] : lengths.find((o) => String(o.minutes) === formData.get('minutes'))
  if (!length) return { message: 'That length isn’t offered any more. Please choose again.', taken: true, values }

  const { answers, errors: answerErrors } = readAnswers(parseQuestions(pub.page.questions), (n) => formData.getAll(n).map(String))
  Object.assign(errors, answerErrors)
  if (!parsed.success || Object.keys(errors).length) return { errors, values }

  let result: Awaited<ReturnType<typeof bookCall>>
  try {
    const over = await overLimit(parsed.data.email, pub.page.id, others.emails)
    if (over) return { message: tooMany[over], values }
    result = await bookCall({ ...pub, page: pageForLength(pub.page, length) }, parsed.data, { answers, others: others.emails })
  } catch (error) {
    console.error('Booking failed', error)
    return { message: 'Something went wrong with your booking. Please try again.', values }
  }
  if (!result.ok) return { message: reasons[result.reason], taken: result.reason === 'taken', values }
  const confirmation = `${bookingPath(pub.business.slug, pub.page.slug)}/booked/${result.bookingId}`
  // Only this browser gets to see the details there (D-079). Everyone else has to have the email.
  const token = guestToken(result.bookingId)
  // Inside another website, browsers drop our cookies and only the embedded page itself may be shown (D-096).
  if (embedded) {
    if (result.checkoutUrl) return { payUrl: result.checkoutUrl }
    const view = await bookingView(result.bookingId)
    if (view && token) {
      const { title, startsAt, endsAt, guestTimezone, locationType, locationDetail, guestInvite, status, holdExpiresAt, priceCents } = view.booking
      const request = status === 'requested' && holdExpiresAt ? { answerBy: holdExpiresAt, price: priceCents ? formatCents(priceCents) : undefined } : undefined
      return { booked: { booking: { title, startsAt, endsAt, guestTimezone, locationType, locationDetail: request ? null : locationDetail, guestInvite }, request, email: parsed.data.email, hostName: view.hostName, token, manageUrl: manageUrl(result.bookingId), cancelOnly: cancelOnlyFor(view.booking) } }
    }
  }
  if (token) (await cookies()).set(BOOKED_COOKIE, token, { path: confirmation, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 24 * 3600 })
  // Paid calls go to Stripe Checkout; free calls straight to the confirmation.
  redirect(result.checkoutUrl ?? confirmation)
}
