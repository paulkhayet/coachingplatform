'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookings } from '@/db/schema'
import { ANSWERED, NO_PAYMENTS, NOTE_TOO_LONG, noteFrom } from '@/lib/booking/answers'
import { ANYONE_ELSE, acceptRequest, cancelBooking, closeRequest, rescheduleBooking, setNoShow } from '@/lib/booking/server'
import { allow } from '@/lib/rate-limit'
import { canAssignHosts, canChangeBooking } from '@/lib/roles'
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
  return rows.length ? { user, allowed: rows.some((b) => canChangeBooking(user, workspaces, b)), inCharge: workspaces.some((w) => w.businessId === rows[0].businessId && canAssignHosts(w.role)), over: rows[0].endsAt <= new Date() } : null
}

const NOT_YOURS = 'Only its host, an owner or an administrator can answer this.'

/** The same people say yes to a guest's request (D-105). */
export async function acceptAsHost(id: string, _prev: HostChangeState): Promise<HostChangeState> {
  const b = await bookingToChange(id)
  if (!b) return { message: ANSWERED }
  if (!b.allowed) return { message: NOT_YOURS }
  const result = await acceptRequest(id)
  if (!result.ok) return { message: result.reason === 'payments' ? NO_PAYMENTS : ANSWERED }
  revalidatePath('/app', 'layout')
  redirect(`/app/bookings/${id}?done=accepted`)
}

/** …or no, with a message if they like. */
export async function declineAsHost(id: string, _prev: HostChangeState, formData: FormData): Promise<HostChangeState> {
  const note = noteFrom(formData)
  if (note.length > 500) return { message: NOTE_TOO_LONG, note }
  const b = await bookingToChange(id)
  if (!b) return { message: ANSWERED, note }
  if (!b.allowed) return { message: NOT_YOURS, note }
  if (!(await closeRequest(id, 'business', note, b.user.id))) return { message: ANSWERED, note }
  revalidatePath('/app', 'layout')
  redirect(`/app/bookings/${id}?done=declined`)
}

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

/**
 * The same people move a booking to another time the host is free (D-088). Owners and administrators can also give it to
 * someone else (D-151). The guest is told, with the note.
 */
export async function moveAsHost(id: string, _prev: HostChangeState, formData: FormData): Promise<HostChangeState> {
  const note = noteFrom(formData)
  if (note.length > 500) return { message: NOTE_TOO_LONG, note }
  const start = z.iso.datetime({ offset: true }).safeParse(formData.get('start'))
  if (!start.success) return { message: 'Choose a new time.', note }
  const b = await bookingToChange(id)
  if (!b) return { message: 'This booking can’t be moved any more.', note }
  if (!b.allowed) return { message: 'Only its host, an owner or an administrator can move this.', note }
  const to = z.union([z.literal(ANYONE_ELSE), z.uuid()]).optional().safeParse(formData.get('to') || undefined)
  if (!to.success || (to.data && !b.inCharge)) return { message: 'Only an owner or an administrator can change who hosts this.', note }
  if (!(await allow('hostMovesPerBooking', id))) return { message: 'This booking has been moved a lot today. Please try again tomorrow.', note }
  const result = await rescheduleBooking(id, new Date(start.data), new Date(), { userId: b.user.id, note, to: to.data })
  if (!result.ok) {
    return {
      note,
      message: result.reason === 'taken' ? 'That time isn’t free any more. Please choose another.' : result.reason === 'calendar' ? 'Google Calendar can’t be checked right now, so we can’t confirm times. Please try again in a few minutes.' : 'This booking can’t be moved any more.',
    }
  }
  revalidatePath('/app/bookings')
  redirect(`/app/bookings/${id}?done=${to.data ? 'given' : 'moved'}`)
}

/** The same people say whether a guest came (D-158). It can send the event type's own email about it, so it can be taken back. */
export async function markNoShow(id: string, noShow: boolean): Promise<{ message: string } | undefined> {
  const b = await bookingToChange(id)
  if (!b?.allowed) return { message: 'Only its host, an owner or an administrator can change this.' }
  if (!(await setNoShow(id, noShow))) return { message: 'This can’t be changed now. Refresh the page.' }
  revalidatePath('/app/bookings', 'layout')
}
