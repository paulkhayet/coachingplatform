'use server'

import { revalidatePath } from 'next/cache'
import { listCalendars } from '@/lib/calendars'
import { accountsOf } from '@/lib/calendars/accounts'
import { PROVIDER_NAMES, readChoice } from '@/lib/calendars/names'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { hasLimit } from '@/lib/booking/limits'
import { mostSchema } from '@/lib/booking/schemas'
import { isTimeZone } from '@/lib/time-zones'
import { weekdayOf, weeklyHoursSchema, zonedParts, zonedTime } from '@/lib/slots'

// Every write goes through the signed-in user's Supabase client, so row-level security decides what can
// be changed. A person's hours, time off and calendar belong to them across all their businesses (D-057);
// what one business is offered is set per membership.

export interface AvailabilityState {
  ok?: boolean
  message?: string
  /** The date that was just saved (D-089). */
  date?: string
}

const timezoneSchema = z.string().refine(isTimeZone, 'Choose a time zone')
const PATH = '/app/availability'

export async function saveAvailability(_prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const { user } = await requireWorkspace()
  const tz = timezoneSchema.safeParse(formData.get('timezone'))
  if (!tz.success) return { message: 'Choose a time zone.' }
  let raw: unknown
  try {
    raw = JSON.parse(String(formData.get('weekly') ?? '[]'))
  } catch {
    return { message: 'Something went wrong reading your hours. Try again.' }
  }
  const weekly = weeklyHoursSchema.safeParse(raw)
  if (!weekly.success) return { message: weekly.error.issues[0]?.message ?? 'Check your hours.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_schedules').upsert({
    user_id: user.id,
    timezone: tz.data,
    weekly_hours: weekly.data.sort((a, b) => a.day - b.day || a.start - b.start),
    updated_at: new Date().toISOString(),
  })
  if (error) return { message: 'We couldn’t save your hours. Try again in a moment.' }
  // A personal account keeps its owner's time zone (D-077), so bookings and emails follow a move.
  await supabase.from('businesses').update({ timezone: tz.data }).eq('kind', 'personal').eq('created_by', user.id)
  revalidatePath('/app', 'layout')
  return { ok: true, message: 'Hours saved.' }
}

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Choose a date and time')

export interface LimitsState extends AvailabilityState {
  errors?: Record<string, string>
}

/** The most bookings you take in all (D-160), in every business you work with. Blank ones are no limit. */
export async function saveLimits(_prev: LimitsState, formData: FormData): Promise<LimitsState> {
  const { user, business } = await requireWorkspace()
  const parsed = mostSchema.safeParse(Object.fromEntries(Object.keys(mostSchema.shape).map((k) => [k, String(formData.get(k) ?? '')])))
  if (!parsed.success) return { errors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) }
  // Anyone can take their limits off, whatever their plan is now.
  if (hasLimit(parsed.data) && !(await workspacePlan(business.id)).limits.bookingLimits) return { message: upgradeMessage('bookingLimits', business.kind === 'personal') }
  const supabase = await createClient()
  const { error } = await supabase.from('availability_limits').upsert({
    user_id: user.id,
    max_per_day: parsed.data.maxPerDay,
    max_per_week: parsed.data.maxPerWeek,
    max_per_month: parsed.data.maxPerMonth,
    updated_at: new Date().toISOString(),
  })
  if (error) return { message: 'We couldn’t save that. Try again in a moment.' }
  revalidatePath(PATH)
  return { ok: true, message: hasLimit(parsed.data) ? 'Limits saved.' : 'You have no limits now.' }
}

/** Adds time off. The form's date-times are read in the person's schedule time zone. */
export async function addTimeOff(_prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const { user } = await requireWorkspace()
  const parsed = z
    .object({ start: localDateTime, end: localDateTime, note: z.string().trim().max(200, 'Keep the note under 200 characters'), timezone: timezoneSchema })
    .safeParse({ start: formData.get('start'), end: formData.get('end'), note: formData.get('note') ?? '', timezone: formData.get('timezone') })
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? 'Check the dates.' }

  const toInstant = (v: string) => {
    const [date, time] = v.split('T')
    const [y, m, d] = date.split('-').map(Number)
    const [h, min] = time.split(':').map(Number)
    return zonedTime(y, m, d, h * 60 + min, parsed.data.timezone)
  }
  const startsAt = toInstant(parsed.data.start)
  const endsAt = toInstant(parsed.data.end)
  if (endsAt <= startsAt) return { message: 'Time off must end after it starts.' }
  if (endsAt.getTime() - startsAt.getTime() > 366 * 24 * 3600_000) return { message: 'Add time off a year or less at a time.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_time_off').insert({
    user_id: user.id,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    note: parsed.data.note || null,
  })
  if (error) return { message: 'We couldn’t add that time off. Try again in a moment.' }
  revalidatePath(PATH)
  return { ok: true, message: 'Time off added.' }
}

export async function removeTimeOff(formData: FormData) {
  const { user } = await requireWorkspace()
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return
  const supabase = await createClient()
  await supabase.from('availability_time_off').delete().eq('id', id.data).eq('user_id', user.id)
  revalidatePath(PATH)
}

/**
 * Hours for one date (D-089), used instead of the weekly hours that day. Saving a date again replaces it.
 * The date is one in the person's own time zone.
 */
export async function saveDateHours(_prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const { user } = await requireWorkspace()
  const tz = timezoneSchema.safeParse(formData.get('timezone'))
  const date = String(formData.get('date') ?? '')
  const day = weekdayOf(date)
  if (!tz.success || day === null) return { message: 'Choose a date.' }
  const today = zonedParts(new Date(), tz.data)
  const [y, m, d] = date.split('-').map(Number)
  const away = Date.UTC(y, m - 1, d) - Date.UTC(today.year, today.month - 1, today.day)
  if (away < 0) return { message: 'That date has passed. Choose another.' }
  if (away > 366 * 24 * 3600_000) return { message: 'Choose a date within the next year.' }
  let raw: unknown
  try {
    raw = JSON.parse(String(formData.get('hours') ?? '[]'))
  } catch {
    return { message: 'Something went wrong reading the hours. Try again.' }
  }
  const hours = weeklyHoursSchema.safeParse(Array.isArray(raw) ? raw.map((h) => ({ ...h, day })) : raw)
  if (!hours.success) return { message: hours.error.issues[0]?.message ?? 'Check the hours.' }
  if (hours.data.length === 0) return { message: 'Add at least one block of time. To take the day off, use Time off.' }
  if (hours.data.length > 10) return { message: 'Use 10 blocks of time or fewer.' }

  const supabase = await createClient()
  const { error } = await supabase.from('availability_date_hours').upsert({
    user_id: user.id,
    date,
    hours: hours.data.map(({ start, end }) => ({ start, end })).sort((a, b) => a.start - b.start),
    updated_at: new Date().toISOString(),
  })
  if (error) return { message: 'We couldn’t save those hours. Try again in a moment.' }
  // Time off still wins, which is easy to forget when opening up a day in the middle of it.
  const { data: off } = await supabase.from('availability_time_off').select('id').eq('user_id', user.id)
    .lt('starts_at', zonedTime(y, m, d, Math.max(...hours.data.map((h) => h.end)), tz.data).toISOString())
    .gt('ends_at', zonedTime(y, m, d, Math.min(...hours.data.map((h) => h.start)), tz.data).toISOString()).limit(1)
  revalidatePath(PATH)
  return { ok: true, date, message: off?.length ? 'Saved, but you also have time off that day, and that still blocks you out.' : 'Hours saved for that date.' }
}

export async function removeDateHours(formData: FormData) {
  const { user } = await requireWorkspace()
  const date = String(formData.get('date') ?? '')
  if (weekdayOf(date) === null) return
  const supabase = await createClient()
  await supabase.from('availability_date_hours').delete().eq('user_id', user.id).eq('date', date)
  revalidatePath(PATH)
}

/**
 * Your hours for this business (D-059): your default hours, or separate hours just for it; and which of
 * your calendars its bookings go into (blank = your default).
 */
export async function saveBusinessOffer(_prev: AvailabilityState, formData: FormData): Promise<AvailabilityState> {
  const { user, membership, business } = await requireWorkspace()
  const all = formData.get('mode') !== 'some'
  let offered: z.infer<typeof weeklyHoursSchema> | null = null
  if (!all) {
    let raw: unknown
    try {
      raw = JSON.parse(String(formData.get('weekly') ?? '[]'))
    } catch {
      return { message: 'Something went wrong reading the hours. Try again.' }
    }
    const parsed = weeklyHoursSchema.safeParse(raw)
    if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? 'Check the hours.' }
    if (parsed.data.length === 0) return { message: `Choose at least one block of time for ${business.name}, or use your default hours.` }
    offered = parsed.data.sort((a, b) => a.day - b.day || a.start - b.start)
  }
  const destination = readChoice(String(formData.get('destination') ?? ''))
  if (destination) {
    const account = (await accountsOf(user.id)).find((a) => a.id === destination.accountId)
    if (!account) return { message: 'That calendar isn’t connected any more. Refresh the page and choose another.' }
    try {
      if (!(await listCalendars(account)).some((c) => c.id === destination.calendarId && c.owned)) return { message: 'Choose a calendar you own.' }
    } catch {
      return { message: `We couldn’t reach ${PROVIDER_NAMES[account.provider]}. Try again, or reconnect.` }
    }
  }
  const supabase = await createClient()
  const { error } = await supabase.from('membership_availability').upsert({
    membership_id: membership.id,
    business_id: business.id,
    offered_hours: offered,
    destination_account_id: destination?.accountId ?? null,
    destination_calendar_id: destination?.calendarId ?? null,
    updated_at: new Date().toISOString(),
  })
  if (error) return { message: 'We couldn’t save that. Try again in a moment.' }
  revalidatePath(PATH)
  return { ok: true, message: `Saved your hours for ${business.name}.` }
}
