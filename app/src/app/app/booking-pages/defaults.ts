import type { BookingQuestion, WeeklyWindow } from '@/db/schema'
import { DEFAULT_REMINDERS } from '@/lib/booking/reminders'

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
  /** Dollars as typed, e.g. "45"; blank means free. */
  price: string
  refundCutoffHours: number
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
  price: '',
  refundCutoffHours: 24,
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
}
