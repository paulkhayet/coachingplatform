import { z } from 'zod'
import { isTimeZone } from '@/lib/time-zones'
import { MOST_FIELDS } from './limits'

// Validation for booking pages and guest bookings. Mirrors the database checks in 0006_booking_pages.

export const PAGE_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/

export const LOCATION_TYPES = [
  { value: 'google_meet', label: 'Google Meet' },
  { value: 'video_link', label: 'Video call link' },
  { value: 'phone', label: 'Phone call' },
  { value: 'in_person', label: 'In person' },
  { value: 'zoom', label: 'Zoom' },
] as const

const minutes = (min: number, max: number, label: string) => z.coerce.number().int(`${label} must be whole minutes`).min(min, `${label} must be at least ${min}`).max(max, `${label} can be at most ${max}`)

const most = (max: number) => z.string().trim().transform((s) => (s === '' ? null : Number(s))).pipe(z.number('Use a whole number, or leave it blank').int('Use a whole number, or leave it blank').min(1, 'Use at least 1, or leave it blank for no limit').max(max, `Use at most ${max}, or leave it blank for no limit`).nullable())

/** The longest a host's own cancellation policy can be (D-161). */
export const MAX_CANCEL_POLICY = 600

/** The most bookings in a day (D-090), a week or a month (D-160). Blank means no limit. */
export const mostSchema = z.object({ maxPerDay: most(MOST_FIELDS[0].max), maxPerWeek: most(MOST_FIELDS[1].max), maxPerMonth: most(MOST_FIELDS[2].max) })

export const bookingPageSchema = z.object({
  title: z.string().trim().min(2, 'Give it a name').max(80, 'Keep the name under 80 characters'),
  slug: z.string().trim().toLowerCase().regex(PAGE_SLUG_PATTERN, 'Use lowercase letters, numbers and dashes, starting and ending with a letter or number'),
  description: z.string().trim().max(1000, 'Keep the description under 1,000 characters'),
  durationMinutes: minutes(5, 480, 'Length'),
  locationType: z.enum(['video_link', 'phone', 'in_person', 'zoom', 'google_meet'], 'Choose where it happens'),
  locationDetail: z.string().trim().max(500, 'Keep the location under 500 characters'),
  minNoticeMinutes: minutes(0, 43200, 'Minimum notice'),
  windowDays: minutes(1, 365, 'Booking window'),
  bufferBeforeMinutes: minutes(0, 240, 'Buffer before'),
  bufferAfterMinutes: minutes(0, 240, 'Buffer after'),
  ...mostSchema.shape,
  active: z.boolean(),
})

export type BookingPageInput = z.infer<typeof bookingPageSchema>

/**
 * A number someone could call: 7 to 15 digits, however they space it, with a country code or an extension if
 * they add one. Kept as typed, because guessing at the country gets it wrong (D-091).
 */
export const isPhoneNumber = (text: string) => {
  const [, main] = /^(\+?[\d\s().\-/]+?)(?:\s*(?:x|ext\.?)\s*\d{1,6})?$/i.exec(text) ?? []
  const digits = main?.replace(/\D/g, '').length ?? 0
  return digits >= 7 && digits <= 15 && text.length <= 40
}

export const guestBookingSchema = z.object({
  start: z.iso.datetime({ offset: true, error: 'Choose a time' }),
  name: z.string().trim().min(1, 'Enter your name').max(120, 'Keep your name under 120 characters'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  // Blank unless the booking is a phone call, when it's needed (see bookAction).
  phone: z.string().trim().refine((v) => v === '' || isPhoneNumber(v), 'Enter a phone number, like (555) 010-0199 or +44 20 7946 0000'),
  notes: z.string().trim().max(2000, 'Keep your note under 2,000 characters'),
  // Comes from the guest's browser. One we can't use would break their emails later, so it's dropped here and
  // the host's zone is used instead.
  timezone: z.string().trim().transform((zone) => (isTimeZone(zone) ? zone : '')),
  // A field people never see. Bots that fill in every input get caught by it.
  website: z.string().max(0, 'Something went wrong'),
})

export type GuestBookingInput = z.infer<typeof guestBookingSchema>

/** "Free intro call" → "free-intro-call", within the page slug rules. */
export function pageSlugify(input: string) {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '')
}

/** Groups ISO start times by calendar day in a time zone, keeping order. */
export function groupByDay(starts: string[], timeZone: string) {
  const key = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const days = new Map<string, string[]>()
  for (const s of starts) {
    const k = key.format(new Date(s))
    days.set(k, [...(days.get(k) ?? []), s])
  }
  return days
}
