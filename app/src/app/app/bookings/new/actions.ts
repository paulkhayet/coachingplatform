'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { mayCall } from '@/lib/booking/hosting'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/policy'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { bookCall, findPublicPage, type BookResult } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'
import { bookableTypes, bookingChoices, type Wanted } from './options'

export interface AddBookingState {
  errors?: FieldErrors
  message?: string
  /** What they typed, so the form can refill itself after an error. */
  values?: { name: string; email: string; phone: string }
  /** The time went to someone else meanwhile. */
  taken?: boolean
  /** Booked from the calendar, which stays open (D-127). */
  booked?: { id: string; title: string; name: string; start: string }
}

/** Free times outside the usual hours (D-163), or the name of the plan that adds them. */
export type OtherTimes = string[] | string

/** What the calendar's popup needs to know (D-127). */
export interface BookingChoices {
  types: { id: string; title: string }[]
  type?: { id: string; title: string }
  /** Missing when nobody can host the event type right now. */
  offer?: { minutes: number; lengths: number[]; hosts: { id: string; name: string }[]; host?: string; starts: string[]; others: OtherTimes; calendarUnavailable: boolean; tz: string; askPhone: boolean; price?: string }
}

const wantedSchema = z.object({ type: z.string().optional(), minutes: z.number().optional(), host: z.string().optional() })

export async function loadBookingChoices(wanted: Wanted): Promise<BookingChoices> {
  const { business, membership } = await requireWorkspace()
  const { types, type, lengths, length, host, page, askPhone, times, others, tz } = await bookingChoices(business, membership, wantedSchema.parse(wanted), { startWithFirst: true })
  return {
    types: types.map(({ id, title }) => ({ id, title })),
    type: type && { id: type.id, title: type.title },
    offer: type && page && times ? {
      minutes: length.minutes, lengths: lengths.map((o) => o.minutes), hosts: type.choose, host, starts: times.starts.map((s) => s.toISOString()), others: typeof others === 'string' ? others : others.map((s) => s.toISOString()), calendarUnavailable: times.calendarUnavailable,
      tz: tz!, askPhone, price: length.priceCents === null ? undefined : formatCents(length.priceCents),
    } : undefined,
  }
}

const guestSchema = guestBookingSchema.pick({ start: true, email: true, phone: true }).extend({
  name: z.string().trim().min(1, 'Enter their name').max(120, 'Keep the name under 120 characters'),
})

/** The host's side books a time for a guest, for example after a phone call (D-106). `stay` is for the calendar's popup (D-127). */
export async function addBooking(chosen: { type: string; minutes: number; host?: string; stay?: boolean }, _prev: AddBookingState, formData: FormData): Promise<AddBookingState> {
  const { user, business, membership } = await requireWorkspace()
  const text = (key: string) => String(formData.get(key) ?? '')
  const values = { name: text('name'), email: text('email'), phone: text('phone') }
  // Everything about the event type is looked up again: what the form says only picks from it.
  const type = (await bookableTypes(business.id, membership)).find((t) => t.id === chosen.type)
  const pub = type && await findPublicPage(business.slug, type.slug)
  const length = pub && lengthOptions(pub.page).find((o) => o.minutes === chosen.minutes)
  if (!type || !pub || !length) return { message: 'This event type has changed. Refresh the page and try again.', values }
  const host = type.host ?? type.choose.find((p) => p.id === chosen.host)?.id
  if (chosen.host && !host) return { message: 'That person doesn’t host this any more. Choose someone else.', values }

  const byPhone = mayCall(pub.page, pub.hosts.filter((h) => !host || h.id === host))
  const parsed = guestSchema.safeParse({ start: text('start'), ...values, phone: byPhone ? values.phone : '' })
  const errors = parsed.success ? {} : fieldErrors(parsed.error)
  if (byPhone && !values.phone.trim()) errors.phone = 'Enter the number to call'
  if (!parsed.success || errors.phone) return { errors, values }
  const anyHours = text('anyHours') === '1'
  const { limits, personal } = await workspacePlan(business.id)
  if (anyHours && !limits.anyHours) return { message: upgradeMessage('anyHours', personal), values }
  if (!(await allow('addedPerPerson', user.id))) return { message: 'You’ve booked a lot of guests today. Please try again tomorrow, or send them your booking link.', values }
  if (!(await allow('bookingsPerEmail', parsed.data.email))) return { message: 'That email address has had a lot of bookings today. Please try again tomorrow.', values }

  let result: BookResult
  try {
    result = await bookCall({ ...pub, page: pageForLength(pub.page, length) }, { ...parsed.data, notes: '', timezone: '', website: '' }, { answers: [], addedBy: { userId: user.id, host, anyHours } })
  } catch (error) {
    report('Booking for a guest failed', error)
    return { message: 'Something went wrong, and nothing was booked. Please try again.', values }
  }
  if (!result.ok) {
    // Shows the times that are still free.
    revalidatePath('/app/bookings/new')
    return { taken: result.reason !== 'calendar', message: result.reason === 'calendar' ? 'Google Calendar can’t be checked right now, so we can’t confirm times. Please try again in a few minutes.' : 'That time isn’t free any more. Please choose another.', values }
  }
  revalidatePath('/app', 'layout')
  if (chosen.stay) return { booked: { id: result.bookingId, title: type.title, name: parsed.data.name, start: parsed.data.start } }
  redirect(`/app/bookings/${result.bookingId}?done=added`)
}
