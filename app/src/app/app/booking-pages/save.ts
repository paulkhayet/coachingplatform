import 'server-only'
import { and, eq, getTableColumns } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookingPages as bookingPagesTable } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { pagesInTheWay, workspacePlan, type ActivePage } from '@/lib/billing/server'
import { MAX_PLACES, MIN_PLACES } from '@/lib/booking/group'
import { addsLengths, lengthOptions, lengthsSchema, type LengthOption } from '@/lib/booking/lengths'
import { makesOwnLink } from '@/lib/booking/meeting'
import { parseDollars } from '@/lib/booking/policy'
import { questionsSchema } from '@/lib/booking/questions'
import { MAX_REMINDER_NOTE, remindersSchema, remindersToSave } from '@/lib/booking/reminders'
import { bookingPageSchema } from '@/lib/booking/schemas'
import { isGoogleCalendarConfigured } from '@/lib/google/server'
import { weeklyHoursSchema } from '@/lib/slots'
import type { createClient } from '@/lib/supabase/server'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import type { Workspace } from '@/lib/workspace'
import { isZoomConfigured } from '@/lib/zoom/server'
import { coachOptions, swapsWith } from './hosts'

// Reads the event type form and gets it ready to save, for event types and for client links, which have the same
// settings (D-138).

export interface BookingPageState {
  errors?: FieldErrors
  message?: string
  /** The plan can't take another active one, so it can only be saved turned off (D-129). */
  full?: boolean
  values?: Record<string, string>
}

const PLACES = `Use a whole number from ${MIN_PLACES} to ${MAX_PLACES}`

const extraSchema = z.object({
  priceCents: z.number().int().min(50, 'Charge at least $0.50, or leave the price blank if it’s free').max(1_000_000, 'Charge at most $10,000').nullable(),
  refundCutoffHours: z.coerce.number().int('Use whole hours').min(0, 'Use 0 or more hours').max(720, 'Use at most 720 hours (30 days)'),
  questions: questionsSchema,
  lengths: lengthsSchema,
  // Group events (D-102): null means one guest at a time.
  places: z.number(PLACES).int(PLACES).min(MIN_PLACES, PLACES).max(MAX_PLACES, PLACES).nullable(),
  // Its own hours (D-103): null means the host's usual ones.
  hours: weeklyHoursSchema.min(1, 'Choose at least one day').nullable(),
  reminders: remindersSchema,
  reminderNote: z.string().trim().max(MAX_REMINDER_NOTE, `Use at most ${MAX_REMINDER_NOTE} characters`),
})

export function read(formData: FormData) {
  const raw = Object.fromEntries(['title', 'slug', 'description', 'durationMinutes', 'locationType', 'locationDetail', 'minNoticeMinutes', 'windowDays', 'bufferBeforeMinutes', 'bufferAfterMinutes', 'maxPerDay', 'places', 'hours', 'reminders', 'reminderNote', 'price', 'refundCutoffHours', 'questions', 'lengths'].map((k) => [k, String(formData.get(k) ?? '')]))
  // The button that was pressed says so: “Create event type”, or “Save and turn on” (D-129).
  const active = formData.get('active') === 'on'
  const askNotes = formData.get('askNotes') === 'on'
  // A group event has one length, and everyone books their own place.
  const group = formData.get('groupEvent') === 'on'
  if (group) raw.lengths = '[]'
  const allowOthers = !group && formData.get('allowOthers') === 'on'
  const needsApproval = !group && formData.get('needsApproval') === 'on'
  const unlisted = formData.get('listed') !== 'on'
  const values = { ...raw, groupEvent: group ? 'on' : '', askNotes: askNotes ? 'on' : '', allowOthers: allowOthers ? 'on' : '', needsApproval: needsApproval ? 'on' : '' }
  // Guests choosing from several lengths (D-100): the first one stands in for the event type's length and price.
  const lengths = readLengths(raw.lengths)
  const several = Array.isArray(lengths) && lengths.length > 0
  const base = bookingPageSchema.safeParse({ ...raw, active, ...(several ? { durationMinutes: 30 } : {}) })
  const price = several ? null : parseDollars(raw.price)
  const json = (text: string, unreadable: unknown): unknown => {
    try {
      return JSON.parse(text)
    } catch {
      return unreadable
    }
  }
  const questions = json(raw.questions || '[]', null)
  const hours = raw.hours ? json(raw.hours, []) : null
  const extra = extraSchema.safeParse({ priceCents: Number.isNaN(price) ? -1 : price, refundCutoffHours: raw.refundCutoffHours, questions, lengths, places: group ? Number(raw.places.trim() || Number.NaN) : null, hours, reminders: json(raw.reminders || '[]', null), reminderNote: raw.reminderNote })
  const errors: FieldErrors = { ...(base.success ? {} : fieldErrors(base.error)), ...(extra.success ? {} : fieldErrors(extra.error)) }
  if (Number.isNaN(price)) errors.priceCents = 'Enter a price like 45 or 45.50'
  if (raw.locationType === 'zoom' && !isZoomConfigured) errors.locationType = 'Zoom isn’t available yet. Choose another option.'
  if (raw.locationType === 'google_meet' && !isGoogleCalendarConfigured) errors.locationType = 'Google Meet isn’t available yet. Choose another option.'
  if (!base.success || !extra.success || errors.locationType) return { values, errors, data: null }
  const [first] = extra.data.lengths
  return { values, errors: {} as FieldErrors, data: { ...base.data, ...extra.data, ...(first ? { durationMinutes: first.minutes, priceCents: first.priceCents } : {}), askNotes, allowOthers, needsApproval, unlisted } }
}

/** The lengths and prices as the form sends them: text, because that's what people type. */
function readLengths(raw: string): unknown {
  try {
    const rows = z.array(z.object({ minutes: z.string(), price: z.string() })).parse(JSON.parse(raw || '[]'))
    return rows.map((r) => ({ minutes: r.minutes.trim() === '' ? Number.NaN : Number(r.minutes), priceCents: parseDollars(r.price) }))
  } catch {
    return null
  }
}

/** Every one of their calendars is checked for each guest who looks. */
const MAX_TOGETHER = 10

type Read = z.infer<typeof bookingPageSchema> & z.infer<typeof extraSchema> & { askNotes: boolean; allowOthers: boolean; needsApproval: boolean; unlisted: boolean }

/** What to save. Whether it's on, and who hosts, are decided apart from these. */
export const settings = (d: Read) => ({
  askNotes: d.askNotes,
  allowOthers: d.allowOthers,
  needsApproval: d.needsApproval,
  unlisted: d.unlisted,
  priceCents: d.priceCents,
  refundCutoffHours: d.refundCutoffHours,
  questions: d.questions,
  title: d.title,
  slug: d.slug,
  description: d.description || null,
  durationMinutes: d.durationMinutes,
  lengths: d.lengths,
  places: d.places,
  hours: d.hours,
  reminders: remindersToSave(d.reminders),
  reminderNote: d.reminderNote || null,
  locationType: d.locationType,
  // Zoom and Google Meet make a link per booking, not a fixed one.
  locationDetail: makesOwnLink(d.locationType) ? null : d.locationDetail || null,
  minNoticeMinutes: d.minNoticeMinutes,
  windowDays: d.windowDays,
  bufferBeforeMinutes: d.bufferBeforeMinutes,
  bufferAfterMinutes: d.bufferAfterMinutes,
  maxPerDay: d.maxPerDay,
}) satisfies Partial<typeof bookingPagesTable.$inferInsert>

const names = getTableColumns(bookingPagesTable)

/** The same, for Supabase, which goes by the names in the database. */
export const columns = (d: Read) => Object.fromEntries(Object.entries(settings(d)).map(([k, v]) => [names[k as keyof typeof names].name, v]))

/**
 * Who takes the page's calls (D-061). Owners and administrators choose one coach, a group ("shared"), or
 * several people together ("everyone", D-095); everyone else always hosts their own pages, and `null` means "leave the host as it is".
 */
export async function readHosts(formData: FormData, isManager: boolean, businessId: string): Promise<{ values: Record<string, string>; error?: string; host?: { id: string | null; pool: string[]; everyone: boolean } }> {
  const asked = formData.get('hostMode')
  const mode = asked === 'shared' || asked === 'everyone' ? asked : 'one'
  const hostId = String(formData.get('hostMembershipId') ?? '')
  const pool = formData.getAll('poolHost').map(String)
  const values = { hostMode: mode, hostMembershipId: hostId, poolHost: pool.join(',') }
  if (!isManager || !formData.has('hostMode')) return { values }
  const allowed = new Set((await coachOptions(businessId)).map((c) => c.id))
  if (mode === 'one') {
    if (!allowed.has(hostId)) return { values, error: 'Choose who hosts.' }
    return { values, host: { id: hostId, pool: [], everyone: false } }
  }
  const chosen = [...new Set(pool)].filter((id) => allowed.has(id))
  if (chosen.length === 0) return { values, error: 'Choose at least one person for the group.' }
  if (mode === 'everyone' && (chosen.length < 2 || chosen.length > MAX_TOGETHER)) return { values, error: `Choose 2 to ${MAX_TOGETHER} people to host together.` }
  return { values, host: { id: null, pool: chosen, everyone: mode === 'everyone' } }
}

/** Makes the page's group of coaches match `pool` (empty for a single-host page). */
export async function saveHosts(supabase: Awaited<ReturnType<typeof createClient>>, pageId: string, businessId: string, pool: string[]) {
  const { error } = await supabase.from('booking_page_hosts').delete().eq('booking_page_id', pageId)
  if (error) return false
  if (pool.length === 0) return true
  const { error: insertError } = await supabase.from('booking_page_hosts').insert(pool.map((membership_id) => ({ booking_page_id: pageId, membership_id, business_id: businessId })))
  return !insertError
}

/**
 * Plan limits (D-072). On the free plan: one active page, no Zoom, one length (D-100), no reminders (D-104).
 * Questions are on every plan (D-134). When editing, only a change counts, so a page set up before a downgrade
 * keeps working as it is. Turning on one that exists already can turn another off (`swap`, D-130); a new one
 * is made turned off instead.
 */
export async function planErrors({ business: { id: businessId }, membership }: Workspace, d: { locationType: string; active: boolean; lengths: LengthOption[]; reminders?: number[]; reminderNote?: string }, pageId?: string): Promise<{ errors: FieldErrors; message?: string; swap?: ActivePage | null }> {
  const { limits, personal } = await workspacePlan(businessId)
  if (limits.zoom && limits.bookingPages === null) return { errors: {} }
  const [before] = pageId
    ? await adminDb().select({ priceCents: bookingPagesTable.priceCents, locationType: bookingPagesTable.locationType, active: bookingPagesTable.active, reminders: bookingPagesTable.reminders, reminderNote: bookingPagesTable.reminderNote, durationMinutes: bookingPagesTable.durationMinutes, lengths: bookingPagesTable.lengths })
      .from(bookingPagesTable).where(and(eq(bookingPagesTable.id, pageId), eq(bookingPagesTable.businessId, businessId)))
    : []
  const errors: FieldErrors = {}
  const had = before ? lengthOptions(before) : []
  if (!limits.severalLengths && addsLengths(had, d.lengths)) errors.lengths = upgradeMessage('severalLengths', personal)
  if (!limits.zoom && d.locationType === 'zoom' && before?.locationType !== 'zoom') errors.locationType = upgradeMessage('zoom', personal)
  // Nothing is sent on the free plan, so a copy can keep what it had.
  if (!limits.reminders && d.reminders && (remindersToSave(d.reminders)?.join() !== before?.reminders?.join() || d.reminderNote !== (before?.reminderNote ?? ''))) errors.reminders = upgradeMessage('reminders', personal)
  const inTheWay = d.active && !before?.active ? await pagesInTheWay(businessId, pageId) : null
  const swap = before ? swapsWith(inTheWay, membership) : null
  return { errors, message: inTheWay && !swap ? upgradeMessage('bookingPages', personal) : undefined, swap }
}
