import type { BookingQuestion, WeeklyWindow } from '@/db/schema'
import { parseAfterLinks, type AfterLink } from '@/lib/booking/after-booking'
import { parseLengths } from '@/lib/booking/lengths'
import { parseQuestions } from '@/lib/booking/questions'
import type { AutoEmail } from '@/lib/booking/auto-emails'
import { DEFAULT_REMINDERS } from '@/lib/booking/reminders'
import { holdsPlaces, type TemplatePart } from '@/lib/booking/template-parts'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { parseWeeklyHours } from '@/lib/slots'

// Apart from form.tsx, because the server can't read values out of a 'use client' file.

export interface PageDefaults {
  title: string
  slug: string
  description: string
  durationMinutes: number
  locationType: string
  locationDetail: string
  minNoticeMinutes: number
  windowDays: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  /** As typed; blank means no limit. */
  maxPerDay: string
  maxPerWeek: string
  maxPerMonth: string
  /** Dollars as typed, e.g. "45"; blank means free. */
  price: string
  refundCutoffHours: number
  cancelPolicy: string
  afterUrl: string
  afterLinks: AfterLink[]
  /** What guests choose from, as typed; empty when there's one length (D-100). */
  lengths: { minutes: string; price: string }[]
  questions: BookingQuestion[]
  askNotes: boolean
  allowOthers: boolean
  /** Guests ask, and the host says yes (D-105). */
  needsApproval: boolean
  /** Shown on the host's booking page. Its own link works either way (D-137). */
  listed: boolean
  /** How many guests can take the same time, as typed; blank means one at a time (D-102). */
  places: string
  /** Its own hours, or null to use its host's usual ones (D-103). */
  hours: WeeklyWindow[] | null
  /** Minutes before it starts (D-104). */
  reminders: number[]
  reminderNote: string
  emails: AutoEmail[]
}

export const NEW_PAGE: PageDefaults = {
  title: '',
  slug: '',
  description: '',
  durationMinutes: 30,
  locationType: 'video_link',
  locationDetail: '',
  minNoticeMinutes: 240,
  windowDays: 30,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  maxPerDay: '',
  maxPerWeek: '',
  maxPerMonth: '',
  price: '',
  refundCutoffHours: 24,
  cancelPolicy: '',
  afterUrl: '',
  afterLinks: [],
  lengths: [],
  questions: [],
  askNotes: true,
  allowOthers: false,
  needsApproval: false,
  listed: true,
  places: '',
  hours: null,
  reminders: DEFAULT_REMINDERS,
  reminderNote: '',
  emails: [],
}

/** A client link that starts blank (D-138). Sessions are usually an hour, and often weeks ahead. */
export const NEW_CLIENT_LINK: PageDefaults = { ...NEW_PAGE, durationMinutes: 60, windowDays: MAX_LOOKAHEAD_DAYS, listed: false }

/** A one-off meeting that starts blank (D-167). */
export const NEW_ONE_OFF: PageDefaults = { ...NEW_PAGE, windowDays: MAX_LOOKAHEAD_DAYS, listed: false }

/** A one-off that starts from an event type, price and all. */
export const forOneOff = (d: PageDefaults): PageDefaults => ({ ...d, slug: '', places: '', listed: false, maxPerDay: '', maxPerWeek: '', maxPerMonth: '', windowDays: Math.min(d.windowDays, MAX_LOOKAHEAD_DAYS) })

/**
 * A client link that starts from an event type. Its price and approval stay behind, because the host has usually
 * been paid and has said yes, and so does its booking window if it's too short for a run of weekly sessions.
 */
export const forClient = (d: PageDefaults): PageDefaults => ({
  ...d, slug: '', places: '', listed: false, price: '', lengths: d.lengths.map((l) => ({ ...l, price: '' })), needsApproval: false, windowDays: MAX_LOOKAHEAD_DAYS,
})

/** An event type, or a client link's settings, as Supabase returns it. */
export type PageRow = {
  id: string
  title: string
  slug: string
  description: string | null
  duration_minutes: number
  lengths: unknown
  location_type: string
  location_detail: string | null
  min_notice_minutes: number
  window_days: number
  buffer_before_minutes: number
  buffer_after_minutes: number
  max_per_day: number | null
  max_per_week: number | null
  max_per_month: number | null
  active: boolean
  price_cents: number | null
  refund_cutoff_hours: number
  cancel_policy: string | null
  after_url: string | null
  after_links: unknown
  questions: unknown
  ask_notes: boolean
  allow_others: boolean
  needs_approval: boolean
  unlisted: boolean
  places: number | null
  bookable_until: string | null
  open_times?: unknown
  hours: unknown
  reminders: number[] | null
  reminder_note: string | null
  emails: AutoEmail[] | null
  host_membership_id: string | null
  needs_everyone: boolean
  guest_picks: boolean
  group_id: string | null
  template_id: string | null
  archived_at: string | null
  updated_at: string
}

/** A price as it's typed, e.g. "45" or "45.50". */
const dollars = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0))

/** What the form shows for one that's saved. */
export const defaultsFrom = (p: PageRow): PageDefaults => ({
  title: p.title,
  slug: p.slug,
  description: p.description ?? '',
  durationMinutes: p.duration_minutes,
  locationType: p.location_type,
  locationDetail: p.location_detail ?? '',
  minNoticeMinutes: p.min_notice_minutes,
  windowDays: p.window_days,
  bufferBeforeMinutes: p.buffer_before_minutes,
  bufferAfterMinutes: p.buffer_after_minutes,
  maxPerDay: String(p.max_per_day ?? ''),
  maxPerWeek: String(p.max_per_week ?? ''),
  maxPerMonth: String(p.max_per_month ?? ''),
  price: dollars(p.price_cents),
  lengths: parseLengths(p.lengths).map((o) => ({ minutes: String(o.minutes), price: dollars(o.priceCents) })),
  refundCutoffHours: p.refund_cutoff_hours,
  cancelPolicy: p.cancel_policy ?? '',
  afterUrl: p.after_url ?? '',
  afterLinks: parseAfterLinks(p.after_links),
  questions: parseQuestions(p.questions),
  askNotes: p.ask_notes,
  allowOthers: p.allow_others,
  needsApproval: p.needs_approval,
  listed: !p.unlisted,
  places: String(p.places ?? ''),
  hours: p.hours === null ? null : parseWeeklyHours(p.hours),
  reminders: p.reminders ?? DEFAULT_REMINDERS,
  reminderNote: p.reminder_note ?? '',
  emails: p.emails ?? [],
})

/** Puts what a template keeps the same into a copy's form, as it's saved, whatever was sent (D-157). */
export function fillIn(formData: FormData, d: PageDefaults, locked: readonly TemplatePart[]) {
  const put = (fields: Partial<Record<string, string | number>>) => Object.entries(fields).forEach(([name, value]) => formData.set(name, String(value)))
  const tick = (name: string, on: boolean) => (on ? formData.set(name, 'on') : formData.delete(name))
  const parts: Record<TemplatePart, () => void> = {
    name: () => put({ title: d.title, description: d.description }),
    length: () => put({ durationMinutes: d.durationMinutes, lengths: JSON.stringify(d.lengths), price: d.price, refundCutoffHours: d.refundCutoffHours }),
    where: () => put({ locationType: d.locationType, locationDetail: d.locationDetail }),
    hours: () => put({ hours: d.hours ? JSON.stringify(d.hours) : '' }),
    rules: () => put({ minNoticeMinutes: d.minNoticeMinutes, windowDays: d.windowDays, bufferBeforeMinutes: d.bufferBeforeMinutes, bufferAfterMinutes: d.bufferAfterMinutes, maxPerDay: d.maxPerDay, maxPerWeek: d.maxPerWeek, maxPerMonth: d.maxPerMonth }),
    guests: () => { put({ cancelPolicy: d.cancelPolicy }); tick('allowOthers', d.allowOthers); tick('needsApproval', d.needsApproval) },
    questions: () => { put({ questions: JSON.stringify(d.questions) }); tick('askNotes', d.askNotes) },
    after: () => put({ afterUrl: d.afterUrl, afterLinks: JSON.stringify(d.afterLinks) }),
    reminders: () => put({ reminders: JSON.stringify(d.reminders), reminderNote: d.reminderNote }),
    emails: () => put({ emails: JSON.stringify(d.emails) }),
  }
  for (const part of locked) parts[part]()
  if (holdsPlaces(locked)) {
    tick('groupEvent', d.places !== '')
    put({ places: d.places })
  }
}
