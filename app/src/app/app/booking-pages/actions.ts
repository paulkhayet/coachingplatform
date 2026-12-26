'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace, type Workspace } from '@/lib/workspace'
import { weeklyHoursSchema } from '@/lib/slots'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { makesOwnLink } from '@/lib/booking/meeting'
import { bookingPageSchema } from '@/lib/booking/schemas'
import { addsQuestions, parseQuestions, questionsSchema } from '@/lib/booking/questions'
import { copySlug, copyTitle } from '@/lib/booking/copies'
import { addsLengths, lengthOptions, lengthsSchema, parseLengths, type LengthOption } from '@/lib/booking/lengths'
import { MAX_PLACES, MIN_PLACES } from '@/lib/booking/group'
import { MAX_REMINDER_NOTE, remindersSchema, remindersToSave } from '@/lib/booking/reminders'
import { parseDollars } from '@/lib/booking/policy'
import { canAssignHosts } from '@/lib/roles'
import { coachOptions, sharedHosts, swapsWith } from './hosts'
import { isGoogleCalendarConfigured } from '@/lib/google/server'
import { isZoomConfigured } from '@/lib/zoom/server'
import { adminDb } from '@/db/server'
import { bookingPages as bookingPagesTable, type BookingQuestion } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { pagesInTheWay, swapActivePages, workspacePlan, type ActivePage } from '@/lib/billing/server'
import { and, eq } from 'drizzle-orm'

// Booking pages are written with the signed-in user's Supabase client, so row-level security decides
// who may create or change them (a coach for their own pages; owners and administrators for any).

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

function read(formData: FormData) {
  const raw = Object.fromEntries(['title', 'slug', 'description', 'durationMinutes', 'locationType', 'locationDetail', 'minNoticeMinutes', 'windowDays', 'bufferBeforeMinutes', 'bufferAfterMinutes', 'maxPerDay', 'places', 'hours', 'reminders', 'reminderNote', 'price', 'refundCutoffHours', 'questions', 'lengths'].map((k) => [k, String(formData.get(k) ?? '')]))
  // The button that was pressed says so: “Create event type”, or “Save and turn on” (D-129).
  const active = formData.get('active') === 'on'
  const askNotes = formData.get('askNotes') === 'on'
  // A group event has one length, and everyone books their own place.
  const group = formData.get('groupEvent') === 'on'
  if (group) raw.lengths = '[]'
  const allowOthers = !group && formData.get('allowOthers') === 'on'
  const needsApproval = !group && formData.get('needsApproval') === 'on'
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
  return { values, errors: {} as FieldErrors, data: { ...base.data, ...extra.data, ...(first ? { durationMinutes: first.minutes, priceCents: first.priceCents } : {}), askNotes, allowOthers, needsApproval } }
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

function columns(d: z.infer<typeof bookingPageSchema> & z.infer<typeof extraSchema> & { askNotes: boolean; allowOthers: boolean; needsApproval: boolean }) {
  return {
    ask_notes: d.askNotes,
    allow_others: d.allowOthers,
    needs_approval: d.needsApproval,
    price_cents: d.priceCents,
    refund_cutoff_hours: d.refundCutoffHours,
    questions: d.questions,
    title: d.title,
    slug: d.slug,
    description: d.description || null,
    duration_minutes: d.durationMinutes,
    lengths: d.lengths,
    places: d.places,
    hours: d.hours,
    reminders: remindersToSave(d.reminders),
    reminder_note: d.reminderNote || null,
    location_type: d.locationType,
    // Zoom and Google Meet make a link per booking, not a fixed one.
    location_detail: makesOwnLink(d.locationType) ? null : d.locationDetail || null,
    min_notice_minutes: d.minNoticeMinutes,
    window_days: d.windowDays,
    buffer_before_minutes: d.bufferBeforeMinutes,
    buffer_after_minutes: d.bufferAfterMinutes,
    max_per_day: d.maxPerDay,
  }
}

/**
 * Who takes the page's calls (D-061). Owners and administrators choose one coach, a group ("shared"), or
 * several people together ("everyone", D-095); everyone else always hosts their own pages, and `null` means "leave the host as it is".
 */
async function readHosts(formData: FormData, isManager: boolean, businessId: string): Promise<{ values: Record<string, string>; error?: string; host?: { id: string | null; pool: string[]; everyone: boolean } }> {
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
async function saveHosts(supabase: Awaited<ReturnType<typeof createClient>>, pageId: string, businessId: string, pool: string[]) {
  const { error } = await supabase.from('booking_page_hosts').delete().eq('booking_page_id', pageId)
  if (error) return false
  if (pool.length === 0) return true
  const { error: insertError } = await supabase.from('booking_page_hosts').insert(pool.map((membership_id) => ({ booking_page_id: pageId, membership_id, business_id: businessId })))
  return !insertError
}

/**
 * Plan limits (D-072). On the free plan: one active page, no Zoom, no
 * questions of your own (D-083), one length (D-100), no reminders (D-104). When editing, only a
 * change counts, so a page set up before a downgrade keeps working as it is. Turning on one that exists
 * already can turn another off (`swap`, D-130); a new one is made turned off instead.
 */
async function planErrors({ business: { id: businessId }, membership }: Workspace, d: { locationType: string; active: boolean; questions: BookingQuestion[]; lengths: LengthOption[]; reminders?: number[]; reminderNote?: string }, pageId?: string): Promise<{ errors: FieldErrors; message?: string; swap?: ActivePage | null }> {
  const { limits, personal } = await workspacePlan(businessId)
  if (limits.zoom && limits.bookingPages === null) return { errors: {} }
  const [before] = pageId
    ? await adminDb().select({ priceCents: bookingPagesTable.priceCents, locationType: bookingPagesTable.locationType, active: bookingPagesTable.active, questions: bookingPagesTable.questions, reminders: bookingPagesTable.reminders, reminderNote: bookingPagesTable.reminderNote, durationMinutes: bookingPagesTable.durationMinutes, lengths: bookingPagesTable.lengths })
      .from(bookingPagesTable).where(and(eq(bookingPagesTable.id, pageId), eq(bookingPagesTable.businessId, businessId)))
    : []
  const errors: FieldErrors = {}
  const had = before ? lengthOptions(before) : []
  if (!limits.severalLengths && addsLengths(had, d.lengths)) errors.lengths = upgradeMessage('severalLengths', personal)
  if (!limits.zoom && d.locationType === 'zoom' && before?.locationType !== 'zoom') errors.locationType = upgradeMessage('zoom', personal)
  if (!limits.customQuestions && addsQuestions(parseQuestions(before?.questions ?? []), parseQuestions(d.questions))) errors.questions = upgradeMessage('customQuestions', personal)
  // Nothing is sent on the free plan, so a copy can keep what it had.
  if (!limits.reminders && d.reminders && (remindersToSave(d.reminders)?.join() !== before?.reminders?.join() || d.reminderNote !== (before?.reminderNote ?? ''))) errors.reminders = upgradeMessage('reminders', personal)
  const inTheWay = d.active && !before?.active ? await pagesInTheWay(businessId, pageId) : null
  const swap = before ? swapsWith(inTheWay, membership) : null
  return { errors, message: inTheWay && !swap ? upgradeMessage('bookingPages', personal) : undefined, swap }
}

function dbError(code: string | undefined, raw: Record<string, string>): BookingPageState {
  if (code === '23505') return { errors: { slug: 'You already have an event type with that link, maybe an archived one. Try another.' }, values: raw }
  return { message: 'We couldn’t save this. Try again in a moment.', values: raw }
}

export async function createBookingPage(_prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { membership, business } = workspace
  const { values: base, errors, data: parsed } = read(formData)
  const hosts = await readHosts(formData, canAssignHosts(membership.role), business.id)
  const raw = { ...base, ...hosts.values }
  if (hosts.error) errors.host = hosts.error
  if (!parsed || hosts.error) return { errors, values: raw }
  const limited = await planErrors(workspace, parsed)
  if (limited.message || Object.keys(limited.errors).length) return { errors: limited.errors, message: limited.message, full: Boolean(limited.message), values: raw }
  const host = hosts.host ?? { id: membership.id, pool: [], everyone: false }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('booking_pages')
    .insert({ ...columns(parsed), active: parsed.active, business_id: business.id, host_membership_id: host.id, needs_everyone: host.everyone })
    .select('id')
    .single<{ id: string }>()
  if (error || !data) return dbError(error?.code, raw)
  if (host.pool.length && !(await saveHosts(supabase, data.id, business.id, host.pool))) {
    // Without its coaches a shared page can't be booked; don't leave it live half-made.
    await supabase.from('booking_pages').update({ active: false }).eq('id', data.id)
    redirect(`/app/booking-pages/${data.id}?hosts=failed`)
  }
  revalidatePath('/app/booking-pages')
  redirect(`/app/booking-pages/${data.id}?${parsed.active ? 'live' : 'saved'}=1`)
}

export async function updateBookingPage(id: string, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { membership, business } = workspace
  const { values: base, errors, data: parsed } = read(formData)
  const hosts = await readHosts(formData, canAssignHosts(membership.role), business.id)
  const raw = { ...base, ...hosts.values }
  if (hosts.error) errors.host = hosts.error
  if (!parsed || hosts.error) return { errors, values: raw }
  const limited = await planErrors(workspace, parsed, id)
  if (limited.message || Object.keys(limited.errors).length) return { errors: limited.errors, message: limited.message, full: Boolean(limited.message), values: raw }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('booking_pages')
    // Saving never turns one off, even from a tab that was open before someone turned it on.
    .update({ ...columns(parsed), ...(parsed.active && !limited.swap ? { active: true } : {}), ...(hosts.host ? { host_membership_id: hosts.host.id, needs_everyone: hosts.host.everyone } : {}), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('business_id', business.id)
    .is('archived_at', null)
    .select('id')
  if (error) return dbError(error.code, raw)
  if (!data?.length) return { message: 'Only its host, an owner or an administrator can change this, and not while it’s archived.', values: raw }
  // Existing bookings stay with the coach they were made with.
  if (hosts.host && !(await saveHosts(supabase, id, business.id, hosts.host.pool))) return { message: 'Saved, but we couldn’t update the group of hosts. Try again.', values: raw }
  if (limited.swap && !(await swapActivePages(business.id, id, limited.swap.id))) return { message: 'Saved, but we couldn’t turn it on. Try again.', values: raw }
  revalidatePath('/app/booking-pages')
  revalidatePath(`/app/booking-pages/${id}`)
  redirect(`/app/booking-pages/${id}?${parsed.active ? 'live' : 'saved'}=1${limited.swap ? `&off=${limited.swap.id}` : ''}`)
}

// ── Turn on and off (D-129) ──────────────────────────────────────────────────────────────────────────

const notAllowed = { message: 'Only its host, an owner or an administrator can change this.' }
const failed = { message: 'That didn’t work. Try again in a moment.' }

export async function turnOnBookingPage(id: string): Promise<BookingPageState> {
  return setActive(id, true)
}

export async function turnOffBookingPage(id: string): Promise<BookingPageState> {
  return setActive(id, false)
}

async function setActive(id: string, active: boolean): Promise<BookingPageState> {
  const { business, membership } = await requireWorkspace()
  if (!z.uuid().safeParse(id).success) return notAllowed
  const supabase = await createClient()
  let swap: ActivePage | null = null
  if (active) {
    const { data: page } = await supabase.from('booking_pages').select('host_membership_id, active').eq('id', id).eq('business_id', business.id).maybeSingle<{ host_membership_id: string | null; active: boolean }>()
    if (!page || !(canAssignHosts(membership.role) || page.host_membership_id === membership.id)) return notAllowed
    const inTheWay = page.active ? null : await pagesInTheWay(business.id, id)
    swap = swapsWith(inTheWay, membership)
    if (inTheWay && !swap) return { message: upgradeMessage('bookingPages', business.kind === 'personal') }
    // On, but with nobody to host it, its link still wouldn't work.
    const { data: host } = page.host_membership_id ? await supabase.from('memberships').select('id').eq('id', page.host_membership_id).eq('status', 'active').maybeSingle() : { data: null }
    if (!host && !(await sharedHosts(business.id)).get(id)?.length) return { message: 'Open it and choose who hosts it first.' }
  }
  if (swap) {
    if (!(await swapActivePages(business.id, id, swap.id))) return failed
    revalidatePath('/app/booking-pages', 'layout')
    // Says which one went off, and marks it in the list.
    redirect(`/app/booking-pages?swapped=${swap.id}`)
  }
  // `updated_at` stays as it was. The form starts again when that changes, and would lose what's been typed.
  const { data, error } = await supabase.from('booking_pages').update({ active }).eq('id', id).eq('business_id', business.id).is('archived_at', null).select('id')
  if (error) return failed
  if (!data?.length) return notAllowed
  revalidatePath('/app/booking-pages')
  revalidatePath(`/app/booking-pages/${id}`)
  return {}
}

// ── Duplicate and archive (D-082) ────────────────────────────────────────────────────────────────────

const COPIED = ['host_membership_id', 'needs_everyone', 'title', 'slug', 'description', 'duration_minutes', 'lengths', 'location_type', 'location_detail', 'min_notice_minutes', 'window_days', 'buffer_before_minutes', 'buffer_after_minutes', 'max_per_day', 'price_cents', 'refund_cutoff_hours', 'questions', 'ask_notes', 'allow_others', 'needs_approval', 'places', 'hours', 'reminders', 'reminder_note'] as const

/** Makes a copy with its own link, turned off until its owner has looked it over. */
export async function duplicateBookingPage(id: string): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { business } = workspace
  if (!z.uuid().safeParse(id).success) return notAllowed
  const supabase = await createClient()
  const [{ data: page }, { data: slugs }, shared] = await Promise.all([
    supabase.from('booking_pages').select(COPIED.join(', ')).eq('id', id).eq('business_id', business.id).maybeSingle<Record<(typeof COPIED)[number], unknown> & { title: string; slug: string; price_cents: number | null; location_type: string; questions: unknown; lengths: unknown }>(),
    supabase.from('booking_pages').select('slug').eq('business_id', business.id).returns<{ slug: string }[]>(),
    sharedHosts(business.id),
  ])
  if (!page || !slugs) return failed
  // A page set up before a downgrade keeps working, but can't be used to make more like it.
  const limited = await planErrors(workspace, { locationType: page.location_type, active: false, questions: parseQuestions(page.questions), lengths: parseLengths(page.lengths) })
  const reason = Object.values(limited.errors)[0]
  if (reason) return { message: reason }

  const { data: copy, error } = await supabase.from('booking_pages')
    .insert({ ...page, business_id: business.id, title: copyTitle(page.title), slug: copySlug(page.slug, slugs.map((s) => s.slug)), active: false })
    .select('id').single<{ id: string }>()
  if (error || !copy) return error?.code === '42501' ? notAllowed : failed
  const pool = page.host_membership_id ? [] : (shared.get(id) ?? [])
  const hostsSaved = pool.length === 0 || (await saveHosts(supabase, copy.id, business.id, pool))
  revalidatePath('/app/booking-pages')
  redirect(`/app/booking-pages/${copy.id}?${hostsSaved ? 'copied=1' : 'hosts=failed'}`)
}

/** Turns an event type off and puts it away. Bookings already made carry on, and guests can still change them. */
export async function archiveBookingPage(id: string): Promise<BookingPageState> {
  return setArchived(id, true)
}

/** Brings an event type back, still turned off, so nobody can book it before its owner is ready. */
export async function restoreBookingPage(id: string): Promise<BookingPageState> {
  return setArchived(id, false)
}

async function setArchived(id: string, archived: boolean): Promise<BookingPageState> {
  const { business } = await requireWorkspace()
  if (!z.uuid().safeParse(id).success) return notAllowed
  const now = new Date().toISOString()
  const supabase = await createClient()
  const change = supabase.from('booking_pages').update({ archived_at: archived ? now : null, active: false, updated_at: now }).eq('id', id).eq('business_id', business.id)
  // Restoring from an old tab must not turn off an event type that's already back in use.
  const { data, error } = await (archived ? change : change.not('archived_at', 'is', null)).select('id')
  if (error) return failed
  if (!data?.length) return notAllowed
  revalidatePath('/app/booking-pages')
  redirect(archived ? `/app/booking-pages?archived=${id}` : `/app/booking-pages/${id}?restored=1`)
}
