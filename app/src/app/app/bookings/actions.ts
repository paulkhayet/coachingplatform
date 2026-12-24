'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookings } from '@/db/schema'
import { cancelBooking } from '@/lib/booking/server'
import { canChangeBooking } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

export interface CancelState {
  message?: string
  note?: string
}

/**
 * Staff cancel a booking: its host (from any of their businesses), or an owner or administrator of its
 * business. The guest is refunded in full if they paid (D-056), and gets the note by email (D-082).
 */
export async function cancelAsHost(id: string, _prev: CancelState, formData: FormData): Promise<CancelState> {
  const { user, workspaces } = await requireWorkspace()
  const note = String(formData.get('note') ?? '').trim()
  if (note.length > 500) return { message: 'Keep the message under 500 characters.', note }
  const cannot = { message: 'This booking can’t be cancelled any more.', note }
  if (!z.uuid().safeParse(id).success) return cannot
  const [b] = await adminDb().select({ businessId: bookings.businessId, hostUserId: bookings.hostUserId, endsAt: bookings.endsAt }).from(bookings).where(eq(bookings.id, id)).limit(1)
  if (!b || !canChangeBooking(user, workspaces, b)) return { message: 'Only its host, an owner or an administrator can cancel this.', note }
  // Cancelling something that already took place would refund it and tell the guest it's off.
  if (b.endsAt <= new Date()) return cannot
  const result = await cancelBooking(id, 'business', new Date(), note)
  if (!result.ok) return cannot
  revalidatePath('/app/bookings')
  redirect(`/app/bookings/${id}?done=cancelled`)
}
