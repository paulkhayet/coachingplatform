import 'server-only'
import { and, eq, getTableColumns, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookingPageHosts, bookingPages as bookingPagesTable } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { pagesInTheWay, workspacePlan, type ActivePage } from '@/lib/billing/server'
import { MAX_PLACES, MIN_PLACES } from '@/lib/booking/group'
import { MAX_IN_TEAMS, MAX_POOLS, MAX_TOGETHER, justOne, splitHosts, type ChosenHosts } from '@/lib/booking/hosting'
import { addsLengths, lengthOptions, lengthsSchema, type LengthOption } from '@/lib/booking/lengths'
import { makesOwnLink } from '@/lib/booking/meeting'
import { parseDollars } from '@/lib/booking/policy'
import { questionsSchema } from '@/lib/booking/questions'
import { autoEmailsSchema, withSince, type AutoEmail } from '@/lib/booking/auto-emails'
import { afterLinksSchema, afterUrlSchema, type AfterLink } from '@/lib/booking/after-booking'
import { MAX_REMINDER_NOTE, remindersSchema, remindersToSave } from '@/lib/booking/reminders'
import { MAX_CANCEL_POLICY, bookingPageSchema } from '@/lib/booking/schemas'
import { isGoogleCalendarConfigured } from '@/lib/google/server'
import { weeklyHoursSchema } from '@/lib/slots'
import type { createClient } from '@/lib/supabase/server'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import type { Workspace } from '@/lib/workspace'
import { isZoomConfigured } from '@/lib/zoom/server'
import { swapsWith, type CoachOption } from './hosts'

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
  emails: autoEmailsSchema,
  afterUrl: afterUrlSchema,
  afterLinks: afterLinksSchema,
  cancelPolicy: z.string().trim().max(MAX_CANCEL_POLICY, `Use at most ${MAX_CANCEL_POLICY} characters`),
  reminderNote: z.string().trim().max(MAX_REMINDER_NOTE, `Use at most ${MAX_REMINDER_NOTE} characters`),
})

export function read(formData: FormData) {
  const raw = Object.fromEntries(['title', 'slug', 'description', 'durationMinutes', 'locationType', 'locationDetail', 'minNoticeMinutes', 'windowDays', 'bufferBeforeMinutes', 'bufferAfterMinutes', 'maxPerDay', 'maxPerWeek', 'maxPerMonth', 'places', 'hours', 'reminders', 'reminderNote', 'emails', 'price', 'refundCutoffHours', 'cancelPolicy', 'afterUrl', 'afterLinks', 'questions', 'lengths'].map((k) => [k, String(formData.get(k) ?? '')]))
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
  const extra = extraSchema.safeParse({ priceCents: Number.isNaN(price) ? -1 : price, refundCutoffHours: raw.refundCutoffHours, questions, lengths, places: group ? Number(raw.places.trim() || Number.NaN) : null, hours, reminders: json(raw.reminders || '[]', null), reminderNote: raw.reminderNote, afterUrl: raw.afterUrl, afterLinks: json(raw.afterLinks || '[]', null), cancelPolicy: raw.cancelPolicy.replaceAll('\r\n', '\n'), emails: json(raw.emails || '[]', null) })
  const errors: FieldErrors = { ...(base.success ? {} : fieldErrors(base.error)), ...(extra.success ? {} : fieldErrors(extra.error)) }
  if (Number.isNaN(price)) errors.priceCents = 'Enter a price like 45 or 45.50'
  if (raw.locationType === 'zoom' && !isZoomConfigured) errors.locationType = 'Zoom isn’t available yet. Choose another option.'
  if (raw.locationType === 'google_meet' && !isGoogleCalendarConfigured) errors.locationType = 'Google Meet isn’t available yet. Choose another option.'
  const noPage = formData.get('afterMode') === 'own' && !raw.afterUrl.trim()
  if (noPage) errors.afterUrl = 'Enter a web address, like example.com/thanks'
  if (!base.success || !extra.success || errors.locationType || noPage) return { values, errors, data: null }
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

type Read = z.infer<typeof bookingPageSchema> & z.infer<typeof extraSchema> & { askNotes: boolean; allowOthers: boolean; needsApproval: boolean; unlisted: boolean }

/** What to save. `had` are the emails it sent by itself before (D-158). Whether it's on, and who hosts, are decided apart from these. */
export const settings = (d: Read, had: readonly AutoEmail[] = []) => ({
  askNotes: d.askNotes,
  allowOthers: d.allowOthers,
  needsApproval: d.needsApproval,
  unlisted: d.unlisted,
  priceCents: d.priceCents,
  refundCutoffHours: d.refundCutoffHours,
  cancelPolicy: d.cancelPolicy || null,
  afterUrl: d.afterUrl,
  afterLinks: d.afterLinks,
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
  emails: withSince(d.emails, had),
  locationType: d.locationType,
  // Zoom and Google Meet make a link per booking, not a fixed one.
  locationDetail: makesOwnLink(d.locationType) ? null : d.locationDetail || null,
  minNoticeMinutes: d.minNoticeMinutes,
  windowDays: d.windowDays,
  bufferBeforeMinutes: d.bufferBeforeMinutes,
  bufferAfterMinutes: d.bufferAfterMinutes,
  maxPerDay: d.maxPerDay,
  maxPerWeek: d.maxPerWeek,
  maxPerMonth: d.maxPerMonth,
}) satisfies Partial<typeof bookingPagesTable.$inferInsert>

const names = getTableColumns(bookingPagesTable)

/** The same, for Supabase, which goes by the names in the database. */
export const columns = (d: Read, had?: readonly AutoEmail[]) => byColumn(settings(d, had))
export const byColumn = (settings: object) => Object.fromEntries(Object.entries(settings).map(([k, v]) => [names[k as keyof typeof names].name, v]))

const hostSchema = z.object({
  id: z.uuid(),
  pool: z.number().int().min(1).max(MAX_POOLS).nullable(),
  priority: z.number().int().min(-1).max(1),
  hours: weeklyHoursSchema.min(1, 'choose at least one day').nullable(),
  locationType: bookingPageSchema.shape.locationType.nullable(),
  locationDetail: bookingPageSchema.shape.locationDetail,
})

/**
 * Who takes the page's calls (D-061), and what each has of their own there (D-150). Someone who has a `choice`
 * (see typeAccess) picks one person, a group ("shared"), or several people together ("everyone", D-095). Everyone else always
 * hosts their own pages, and no `host` means "leave it as it is". `guestsChoose` is off where
 * guests can't choose who they meet: at group events, and on client links.
 */
export async function readHosts(formData: FormData, choice: { options: CoachOption[]; alone?: string[] } | null, { guestsChoose }: { guestsChoose: boolean }): Promise<{ values: Record<string, string>; error?: string; host?: ChosenHosts }> {
  const asked = formData.get('hostMode')
  const mode = asked === 'shared' || asked === 'everyone' ? asked : 'one'
  const hostId = String(formData.get('hostMembershipId') ?? '')
  const values = { hostMode: mode, hostMembershipId: hostId }
  if (!choice || !formData.has('hostMode')) return { values }
  const nameOf = new Map(choice.options.map((c) => [c.id, c.name]))
  if (mode === 'one') return nameOf.has(hostId) && (choice.alone?.includes(hostId) ?? true) ? { values, host: justOne(hostId) } : { values, error: 'Choose who hosts.' }

  const together = mode === 'everyone'
  let sent: unknown[] = []
  try {
    sent = z.array(z.unknown()).parse(JSON.parse(String(formData.get('hosts') ?? '')))
  } catch {
    // Then nobody is chosen.
  }
  const people: ChosenHosts['people'] = []
  for (const one of sent) {
    const id = z.looseObject({ id: z.string() }).safeParse(one).data?.id
    // Someone who has left since the form was opened.
    if (!id || !nameOf.has(id) || people.some((p) => p.id === id)) continue
    const read = hostSchema.safeParse(one)
    if (!read.success) {
      const [issue] = read.error.issues
      return { values, error: `${nameOf.get(id)}: ${issue.message.charAt(0).toLowerCase()}${issue.message.slice(1)}.` }
    }
    const { pool, locationType, locationDetail, ...own } = read.data
    if (!together && locationType === 'zoom' && !isZoomConfigured) return { values, error: 'Zoom isn’t available yet. Choose another place.' }
    if (!together && locationType === 'google_meet' && !isGoogleCalendarConfigured) return { values, error: 'Google Meet isn’t available yet. Choose another place.' }
    // Pools are for hosting together, where everyone is in one place.
    people.push({ ...own, pool: together ? pool : null, locationType: together ? null : locationType, locationDetail: together || !locationType || makesOwnLink(locationType) ? null : locationDetail || null })
  }
  if (people.length === 0) return { values, error: 'Choose at least one person for the group.' }
  if (together) {
    const { always, pools } = splitHosts({ hostMembershipId: null, needsEveryone: true }, people.map((p) => ({ id: p.id, pool: p.pool ?? null })))
    const size = always.length + pools.length
    if (size < 2) return { values, error: pools.length ? 'Choose someone who’s always there too, or a second group. If you only need one person, choose “Whoever’s free from a group”.' : 'Choose at least 2 people to host together.' }
    if (size > MAX_TOGETHER) return { values, error: `At most ${MAX_TOGETHER} people can host a booking together.` }
    if (people.length > MAX_IN_TEAMS) return { values, error: `Choose at most ${MAX_IN_TEAMS} people.` }
  }
  return { values, host: { id: null, people, everyone: together, guestPicks: !together && guestsChoose && formData.get('guestPicks') === 'on' } }
}

/** Makes the page's group of hosts match `people` (empty for a single-host page), all at once or not at all. */
export async function saveHosts(supabase: Awaited<ReturnType<typeof createClient>>, pageId: string, people: ChosenHosts['people']) {
  const { error } = await supabase.rpc('set_event_type_hosts', { p_booking_page_id: pageId, p_hosts: people.map((p) => ({
    membership_id: p.id, pool: p.pool ?? null, priority: p.priority ?? 0, hours: p.hours ?? null, location_type: p.locationType ?? null, location_detail: p.locationDetail ?? null,
  })) })
  return !error
}

/**
 * Plan limits (D-072). On the free plan: one active page, no Zoom, one length (D-100), no reminders (D-104), and only
 * daily limits (D-160).
 * Questions are on every plan (D-134). When editing, only a change counts, so a page set up before a downgrade
 * keeps working as it is. Turning on one that exists already can turn another off (`swap`, D-130); a new one
 * is made turned off instead.
 */
export async function planErrors({ business: { id: businessId }, membership }: Workspace, d: { locationType: string; active: boolean; lengths: LengthOption[]; reminders?: number[]; reminderNote?: string; emails?: { id: string }[]; maxPerWeek?: number | null; maxPerMonth?: number | null; cancelPolicy?: string | null; afterUrl?: string | null; afterLinks?: AfterLink[] }, pageId?: string, host?: ChosenHosts): Promise<{ errors: FieldErrors; message?: string; swap?: ActivePage | null }> {
  const { limits, personal } = await workspacePlan(businessId)
  if (limits.zoom && limits.bookingPages === null) return { errors: {} }
  const [before] = pageId
    ? await adminDb().select({ priceCents: bookingPagesTable.priceCents, locationType: bookingPagesTable.locationType, active: bookingPagesTable.active, reminders: bookingPagesTable.reminders, reminderNote: bookingPagesTable.reminderNote, emails: bookingPagesTable.emails, maxPerWeek: bookingPagesTable.maxPerWeek, maxPerMonth: bookingPagesTable.maxPerMonth, cancelPolicy: bookingPagesTable.cancelPolicy, afterUrl: bookingPagesTable.afterUrl, afterLinks: bookingPagesTable.afterLinks, durationMinutes: bookingPagesTable.durationMinutes, lengths: bookingPagesTable.lengths })
      .from(bookingPagesTable).where(and(eq(bookingPagesTable.id, pageId), eq(bookingPagesTable.businessId, businessId)))
    : []
  const errors: FieldErrors = {}
  const had = before ? lengthOptions(before) : []
  if (!limits.severalLengths && addsLengths(had, d.lengths)) errors.lengths = upgradeMessage('severalLengths', personal)
  if (!limits.zoom && d.locationType === 'zoom' && before?.locationType !== 'zoom') errors.locationType = upgradeMessage('zoom', personal)
  const onZoom = limits.zoom ? [] : (host?.people ?? []).filter((p) => p.locationType === 'zoom').map((p) => p.id)
  if (onZoom.length) {
    const had = pageId ? await adminDb().select({ id: bookingPageHosts.membershipId }).from(bookingPageHosts).where(and(eq(bookingPageHosts.bookingPageId, pageId), eq(bookingPageHosts.locationType, 'zoom'), inArray(bookingPageHosts.membershipId, onZoom))) : []
    if (had.length < onZoom.length) errors.host = upgradeMessage('zoom', personal)
  }
  // Nothing is sent on the free plan, so a copy can keep what it had.
  if (!limits.reminders && d.reminders && (remindersToSave(d.reminders)?.join() !== before?.reminders?.join() || d.reminderNote !== (before?.reminderNote ?? ''))) errors.reminders = upgradeMessage('reminders', personal)
  if (!limits.reminders && d.emails?.some((e) => !before?.emails.some((had) => had.id === e.id))) errors.emails = upgradeMessage('emails', personal)
  if (!limits.bookingLimits) for (const key of ['maxPerWeek', 'maxPerMonth'] as const) if (d[key] && d[key] !== before?.[key]) errors[key] = upgradeMessage('bookingLimits', personal)
  if (!limits.guestExtras && d.cancelPolicy && d.cancelPolicy !== before?.cancelPolicy) errors.cancelPolicy = upgradeMessage('cancelPolicy', personal)
  if (!limits.guestExtras && d.afterUrl && d.afterUrl !== before?.afterUrl) errors.afterUrl = upgradeMessage('afterBooking', personal)
  if (!limits.guestExtras && d.afterLinks?.some((l) => !before?.afterLinks.some((had) => had.url === l.url && had.label === l.label))) errors.afterLinks = upgradeMessage('afterBooking', personal)
  const inTheWay = d.active && !before?.active ? await pagesInTheWay(businessId, pageId) : null
  const swap = before ? swapsWith(inTheWay, membership) : null
  return { errors, message: inTheWay && !swap ? upgradeMessage('bookingPages', personal) : undefined, swap }
}
