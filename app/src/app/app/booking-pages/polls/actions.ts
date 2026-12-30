'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { makesOwnLink } from '@/lib/booking/meeting'
import { readPollTimes } from '@/lib/booking/poll-votes'
import { bookPoll, changePoll, deletePoll, freeTimes, makePoll, pollById, type PollDetails } from '@/lib/booking/polls'
import { bookingPageSchema } from '@/lib/booking/schemas'
import { isGoogleCalendarConfigured } from '@/lib/google/server'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { canAssignHosts } from '@/lib/roles'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace, type Workspace } from '@/lib/workspace'
import { isZoomConfigured } from '@/lib/zoom/server'
import { canRunLink } from '../client-links/access'
import { coachOptions } from '../hosts'

// Meeting polls (D-170). Only the server can write them, so each of these checks who's asking first.

const PATH = '/app/booking-pages/polls'

export interface PollState { errors?: FieldErrors; message?: string }

const schema = bookingPageSchema.pick({ title: true, description: true, durationMinutes: true, locationDetail: true }).extend({
  // Nobody can say who to call when several people are coming.
  locationType: bookingPageSchema.shape.locationType.exclude(['phone'], 'Choose where it happens'),
})

/** Whoever can host a poll that this person makes: anyone who takes bookings for an owner or administrator, and otherwise only themselves. */
async function readHost({ business, membership }: Workspace, asked: unknown) {
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) return membership.id
  return (await coachOptions(business.id)).find((o) => o.id === asked)?.id ?? null
}

async function readForm(workspace: Workspace, formData: FormData): Promise<{ wrong: PollState; details?: undefined } | { wrong?: undefined; details: PollDetails }> {
  const text = (name: string) => String(formData.get(name) ?? '')
  const parsed = schema.safeParse(Object.fromEntries(['title', 'description', 'durationMinutes', 'locationType', 'locationDetail'].map((n) => [n, text(n)])))
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  if (parsed.data?.locationType === 'zoom' && !isZoomConfigured) errors.locationType = 'Zoom isn’t available yet. Choose another option.'
  if (parsed.data?.locationType === 'google_meet' && !isGoogleCalendarConfigured) errors.locationType = 'Google Meet isn’t available yet. Choose another option.'
  const host = await readHost(workspace, text('host'))
  if (!host) errors.host = 'Choose who hosts.'
  let sent: unknown = null
  try {
    sent = JSON.parse(text('times'))
  } catch {
    // Then there are none, and it says so.
  }
  const { times, error } = readPollTimes(sent, new Date())
  if (error) errors.times = error
  if (!parsed.success || !host || !times || Object.keys(errors).length) return { wrong: { errors } }
  const { limits, personal } = await workspacePlan(workspace.business.id)
  if (parsed.data.locationType === 'zoom' && !limits.zoom) return { wrong: { errors: { locationType: upgradeMessage('zoom', personal) } } }
  const { description, locationDetail, ...rest } = parsed.data
  return { details: { times, host, settings: { ...rest, description: description || null, locationDetail: makesOwnLink(rest.locationType) ? null : locationDetail || null } } }
}

export async function createPoll(_prev: PollState, formData: FormData): Promise<PollState> {
  const workspace = await requireWorkspace()
  const { user, business } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.polls) return { message: upgradeMessage('polls', personal) }
  const { wrong, details } = await readForm(workspace, formData)
  if (wrong) return wrong
  if (!(await allow('pollsPerPerson', user.id))) return { message: 'You’ve made a lot of polls today. Please try again tomorrow.' }
  const id = await makePoll(business.id, user.id, details)
  revalidatePath(PATH)
  redirect(`${PATH}/${id}?done=made`)
}

const GONE = 'You can’t change this poll any more. Refresh the page.'

/** A poll the signed-in person can change, or null. */
async function mine(id: string) {
  const workspace = await requireWorkspace()
  const poll = z.uuid().safeParse(id).success ? await pollById(id) : null
  return poll && poll.businessId === workspace.business.id && canRunLink(workspace.membership, poll) ? { ...workspace, poll } : null
}

export async function updatePoll(id: string, _prev: PollState, formData: FormData): Promise<PollState> {
  const found = await mine(id)
  if (!found || found.poll.booking) return { message: GONE }
  const { wrong, details } = await readForm(found, formData)
  if (wrong) return wrong
  await changePoll(found.poll, details)
  revalidatePath(PATH, 'layout')
  redirect(`${PATH}/${id}?done=saved`)
}

export async function removePoll(id: string): Promise<PollState> {
  const found = await mine(id)
  if (!found || found.poll.booking) return { message: GONE }
  await deletePoll(found.poll)
  revalidatePath(PATH)
  redirect(`${PATH}?gone=1`)
}

export interface FreeTimes { /** Every free start in the next 60 days, and which of them are outside the host's usual hours. */ starts: string[]; outside: string[]; unavailable: boolean }

/** When the host could do a meeting this long (D-170). */
export async function loadFreeTimes(minutes: number, host: string): Promise<FreeTimes | null> {
  const workspace = await requireWorkspace()
  const [length, who, { limits }] = [z.number().int().min(5).max(480).safeParse(minutes), await readHost(workspace, host), await workspacePlan(workspace.business.id)]
  if (!length.success || !who || !limits.polls) return null
  const { usual, any, unavailable } = await freeTimes(who, length.data)
  const known = new Set(usual.map(Number))
  return { starts: any.map((s) => s.toISOString()), outside: any.filter((s) => !known.has(s.getTime())).map((s) => s.toISOString()), unavailable }
}

const REASONS: Record<string, string> = {
  taken: 'That time isn’t free any more. Choose another one.',
  calendar: 'Google Calendar can’t be checked right now, so we can’t confirm times. Please try again in a few minutes.',
  booked: 'This poll is being booked already. Refresh the page.',
  nobody: 'Choose at least one person.',
  host: 'Nobody can host this now. Edit the poll and choose who hosts.',
}

/** Books one of the times with the people chosen, and emails them (D-170). */
export async function bookTime(id: string, start: string, _prev: PollState, formData: FormData): Promise<PollState> {
  const found = await mine(id)
  if (!found) return { message: GONE }
  const people = formData.getAll('who').map(String)
  if (!people.length) return { message: REASONS.nobody }
  if (!(await allow('addedPerPerson', found.user.id, undefined, people.length))) return { message: 'You’ve booked a lot of guests today. Please try again tomorrow.' }
  let result: Awaited<ReturnType<typeof bookPoll>>
  try {
    result = await bookPoll(found.poll, start, people, found.user.id)
  } catch (error) {
    report('Booking a poll failed', error)
    return { message: 'Something went wrong, and nothing was booked. Please try again.' }
  }
  if (!result.ok) return { message: REASONS[result.reason] ?? REASONS.taken }
  revalidatePath('/app', 'layout')
  redirect(`${PATH}/${id}?done=${result.missed.length ? `missed-${result.missed.length}` : 'booked'}`)
}
