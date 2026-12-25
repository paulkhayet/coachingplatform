'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { bookCall, findPublicPage, type BookResult } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'
import { bookableTypes } from './options'

export interface AddBookingState {
  errors?: FieldErrors
  message?: string
  /** What they typed, so the form can refill itself after an error. */
  values?: { name: string; email: string; phone: string }
}

const guestSchema = guestBookingSchema.pick({ start: true, email: true, phone: true }).extend({
  name: z.string().trim().min(1, 'Enter their name').max(120, 'Keep the name under 120 characters'),
})

/** The host's side books a time for a guest, for example after a phone call (D-106). */
export async function addBooking(chosen: { type: string; minutes: number; host?: string }, _prev: AddBookingState, formData: FormData): Promise<AddBookingState> {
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

  const byPhone = pub.page.locationType === 'phone'
  const parsed = guestSchema.safeParse({ start: text('start'), ...values, phone: byPhone ? values.phone : '' })
  const errors = parsed.success ? {} : fieldErrors(parsed.error)
  if (byPhone && !values.phone.trim()) errors.phone = 'Enter the number to call'
  if (!parsed.success || errors.phone) return { errors, values }
  if (!(await allow('addedPerPerson', user.id))) return { message: 'You’ve booked a lot of guests today. Please try again tomorrow, or send them your booking link.', values }
  if (!(await allow('bookingsPerEmail', parsed.data.email))) return { message: 'That email address has had a lot of bookings today. Please try again tomorrow.', values }

  let result: BookResult
  try {
    result = await bookCall({ ...pub, page: pageForLength(pub.page, length) }, { ...parsed.data, notes: '', timezone: '', website: '' }, { answers: [], addedBy: { userId: user.id, host } })
  } catch (error) {
    console.error('Booking for a guest failed', error)
    return { message: 'Something went wrong, and nothing was booked. Please try again.', values }
  }
  if (!result.ok) {
    // Shows the times that are still free.
    revalidatePath('/app/bookings/new')
    return { message: result.reason === 'calendar' ? 'Google Calendar can’t be checked right now, so we can’t confirm times. Please try again in a few minutes.' : 'That time isn’t free any more. Please choose another.', values }
  }
  revalidatePath('/app', 'layout')
  redirect(`/app/bookings/${result.bookingId}?done=added`)
}
