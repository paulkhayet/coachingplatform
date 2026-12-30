'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { pollById, pollIdFromToken, vote } from '@/lib/booking/polls'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { myVote, rememberVote } from './mine'

export interface VoteState { errors?: FieldErrors; message?: string; /** Saved, and when, so the form knows it's a new answer. */ saved?: number }

const who = guestBookingSchema.pick({ name: true, email: true, timezone: true, website: true })

/** Saves which times someone can make (D-170). The poll's signed link is the only thing they need. */
export async function sendVote(token: string, _prev: VoteState, formData: FormData): Promise<VoteState> {
  const id = pollIdFromToken(token)
  const poll = id && await pollById(id)
  if (!poll || !poll.page.active) return { message: 'This poll isn’t open any more.' }
  if (poll.booking) return { message: 'A time has been booked already. Refresh the page to see it.' }
  const parsed = who.safeParse(Object.fromEntries(['name', 'email', 'timezone', 'website'].map((n) => [n, String(formData.get(n) ?? '')])))
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  const picked = new Set(formData.getAll('time').map(String))
  const times = poll.times.filter((t) => picked.has(t))
  if (!times.length && formData.get('none') !== 'on') errors.time = 'Tick each time you can make, or say that none of them work'
  if (!parsed.success || Object.keys(errors).length) return { errors, message: errors.website }
  try {
    const address = visitorAddress(await headers())
    if ((address && !(await allow('votesPerAddress', address))) || !(await allow('votesPerPoll', poll.id))) return { message: 'This poll is getting a lot of answers right now. Please try again in an hour.' }
    const result = await vote(poll, parsed.data, times, await myVote())
    if (!result.ok) return result.reason === 'email' ? { errors: { email: 'Someone has already answered with this address.' } } : { message: result.reason === 'full' ? 'This poll has as many answers as it can take.' : 'This poll isn’t here any more.' }
    await rememberVote(token, result.id)
  } catch (error) {
    report('Answering a poll failed', error)
    return { message: 'Something went wrong. Please try again.' }
  }
  revalidatePath(`/p/${token}`)
  return { saved: Date.now() }
}
