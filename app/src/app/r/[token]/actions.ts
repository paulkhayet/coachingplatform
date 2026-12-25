'use server'

import { revalidatePath } from 'next/cache'
import type { AnswerState } from '@/components/booking/answer-request'
import { acceptRequest, closeRequest, requestFromLink } from '@/lib/booking/server'
import { ANSWERED, NO_PAYMENTS, NOTE_TOO_LONG, noteFrom } from '@/lib/booking/answers'

// A host answers a request from their email, without signing in (D-105). The signed link is the only credential, and
// it's good for this one request.

export async function acceptByLink(token: string, _prev: AnswerState): Promise<AnswerState> {
  const found = await requestFromLink(token)
  if (!found) return { message: ANSWERED }
  const result = await acceptRequest(found.booking.id)
  if (!result.ok) return { message: result.reason === 'payments' ? NO_PAYMENTS : ANSWERED }
  revalidatePath(`/r/${token}`)
  return {}
}

export async function declineByLink(token: string, _prev: AnswerState, formData: FormData): Promise<AnswerState> {
  const note = noteFrom(formData)
  if (note.length > 500) return { message: NOTE_TOO_LONG, note }
  const found = await requestFromLink(token)
  // Once it's accepted, cancelling it is done in the app.
  if (!found || found.booking.status !== 'requested' || !(await closeRequest(found.booking.id, 'business', note, found.userId))) return { message: ANSWERED, note }
  revalidatePath(`/r/${token}`)
  return {}
}
