'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookings } from '@/db/schema'
import { cancelBooking, rescheduleBooking } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { canChangeBooking } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

export interface HostChangeState {
  message?: string
  note?: string
}

/** What a host's side can do with a booking: whether it's theirs to change, and whether it has ended. */
async function bookingToChange(id: string) {
  const { user, workspaces } = await requireWorkspace()
  if (!z.uuid().safeParse(id).success) return null
  // Any of the people hosting it can (D-095), and for a guest's place, anyone hosting its group session (D-102).
  const rows = await adminDb().select({ businessId: bookings.businessId, hostUserId: bookings.hostUserId, endsAt: bookings.endsAt }).from(bookings).where(or(eq(bookings.id, id), eq(bookings.mainBookingId, id), eq(bookings.mainBookingId, sql`(select b.session_id from public.bookings b where b.id = ${id}::uuid)`)))
  return rows.length ? { user, allowed: rows.some((b) => canChangeBooking(user, workspaces, b)), over: rows[0].endsAt <= new Date() } : null
}

const noteFrom = (formData: FormData) => String(formData.get('note') ?? '').trim()
const NOTE_TOO_LONG = 'Keep the message under 500 characters.'

/**
 * Staff cancel a booking: its host (from any of their businesses), or an owner or administrator of its
 * business. The guest is refunded in full if they paid (D-056), and gets the note by email (D-082).
 */
export async function cancelAsHost(id: string, _prev: HostChangeState, formData: FormData): Promise<HostChangeState> {
  const note = noteFrom(formData)
  if (note.length > 500) return { message: NOTE_TOO_LONG, note }
  const cannot = { message: 'This booking can’t be cancelled any more.', note }
  const b = await bookingToChange(id)
  if (!b) return cannot
  if (!b.allowed) return { message: 'Only its host, an owner or an administrator can cancel this.', note }
  // Cancelling something that already took place would refund it and tell the guest it's off.
  if (b.over) return cannot
  const result = await cancelBooking(id, 'business', new Date(), note, b.user.id)
  if (!result.ok) return cannot
  revalidatePath('/app/bookings')
  redirect(`/app/bookings/${id}?done=cancelled`)
}

/** The same people move a booking to another time the host is free (D-088). The guest is told, with the note. */
export async function moveAsHost(id: string, _prev: HostChangeState, formData: FormData): Promise<HostChangeState> {
  const note = noteFrom(formData)
  if (note.length > 500) return { message: NOTE_TOO_LONG, note }
  const start = z.iso.datetime({ offset: true }).safeParse(formData.get('start'))
  if (!start.success) return { message: 'Choose a new time.', note }
  const b = await bookingToChange(id)
  if (!b) return { message: 'This booking can’t be moved any more.', note }
  if (!b.allowed) return { message: 'Only its host, an owner or an administrator can move this.', note }
  if (!(await allow('hostMovesPerBooking', id))) return { message: 'This booking has been moved a lot today. Please try again tomorrow.', note }
  const result = await rescheduleBooking(id, new Date(start.data), new Date(), { userId: b.user.id, note })
  if (!result.ok) {
    return {
      note,
      message: result.reason === 'taken' ? 'That time isn’t free any more. Please choose another.' : result.reason === 'calendar' ? 'Google Calendar can’t be checked right now, so we can’t confirm times. Please try again in a few minutes.' : 'This booking can’t be moved any more.',
    }
  }
  revalidatePath('/app/bookings')
  redirect(`/app/bookings/${id}?done=moved`)
}
