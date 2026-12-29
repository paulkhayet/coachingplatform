'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { bookingIdFromToken, cancelBooking, checkoutForRequest, rescheduleBooking } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'

// Guest changes through their emailed link (D-056). The signed token is the only credential.

export interface ManageState {
  message?: string
  ok?: boolean
}

export async function cancelAsGuest(token: string, _prev: ManageState): Promise<ManageState> {
  const id = bookingIdFromToken(token)
  if (!id) return { message: 'This link isn’t valid.' }
  const result = await cancelBooking(id, 'guest')
  if (!result.ok) return { message: 'This call can’t be cancelled any more.' }
  redirect(`/m/${token}?done=cancelled${result.refundFailed ? '&refund=failed' : ''}`)
}

/** Pays for a request the host accepted (D-105). */
export async function payAsGuest(token: string, _prev: ManageState): Promise<ManageState> {
  const id = bookingIdFromToken(token)
  if (!id) return { message: 'This link isn’t valid.' }
  let url: string | null
  try {
    url = await checkoutForRequest(id)
  } catch (error) {
    report('Opening payment for a request failed', error)
    return { message: 'We couldn’t open the payment page. Please try again in a moment.' }
  }
  // Paid already, or it's no longer held for them: the page says which.
  redirect(url ?? `/m/${token}`)
}

export async function rescheduleAsGuest(token: string, _prev: ManageState, formData: FormData): Promise<ManageState> {
  const id = bookingIdFromToken(token)
  if (!id) return { message: 'This link isn’t valid.' }
  const start = z.iso.datetime({ offset: true }).safeParse(formData.get('start'))
  if (!start.success) return { message: 'Choose a new time.' }
  if (!(await allow('movesPerBooking', id))) return { message: 'This booking has been moved a lot today. Please try again tomorrow, or reply to your confirmation email.' }
  const result = await rescheduleBooking(id, new Date(start.data))
  if (!result.ok) {
    return {
      message: result.reason === 'taken' ? 'Sorry, that time was just taken. Please choose another.' : result.reason === 'calendar' ? 'We can’t confirm times right now. Please try again in a few minutes.' : 'This call can’t be changed any more.',
    }
  }
  redirect(`/m/${token}?done=moved`)
}
