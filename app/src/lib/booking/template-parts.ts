import type { settings } from '@/app/app/booking-pages/save'

// What a template can keep the same for everyone who has a copy (D-157). On its own, because the form needs it too.

type Setting = keyof ReturnType<typeof settings>

export const PARTS = {
  name: { label: 'Name and description', settings: ['title', 'description'] },
  length: { label: 'Length and price', settings: ['durationMinutes', 'lengths', 'priceCents', 'refundCutoffHours'] },
  where: { label: 'Where', settings: ['locationType', 'locationDetail'] },
  hours: { label: 'Hours', settings: ['hours'] },
  rules: { label: 'Scheduling rules', settings: ['minNoticeMinutes', 'windowDays', 'bufferBeforeMinutes', 'bufferAfterMinutes', 'maxPerDay', 'maxPerWeek', 'maxPerMonth'] },
  guests: { label: 'Guests', settings: ['allowOthers', 'needsApproval', 'cancelPolicy'] },
  questions: { label: 'Questions', settings: ['questions', 'askNotes'] },
  after: { label: 'After booking', settings: ['afterUrl', 'afterLinks'] },
  reminders: { label: 'Reminder emails', settings: ['reminders', 'reminderNote'] },
  emails: { label: 'Automatic emails', settings: ['emails'] },
} as const satisfies Record<string, { label: string; settings: readonly Setting[] }>

export type TemplatePart = keyof typeof PARTS
export const PART_NAMES = Object.keys(PARTS) as TemplatePart[]
export const isPart = (x: unknown): x is TemplatePart => typeof x === 'string' && Object.hasOwn(PARTS, x)

/** How many guests come at once goes with both its length and its guests, so either of them holds it. */
export const holdsPlaces = (locked: readonly TemplatePart[]) => locked.includes('length') || locked.includes('guests')

/** A group event has one length and no approval, so its length and guests can only be kept together. */
export const lockedParts = (chosen: readonly TemplatePart[], places: number | null): TemplatePart[] =>
  PART_NAMES.filter((p) => chosen.includes(p) || (places !== null && holdsPlaces(chosen) && (p === 'length' || p === 'guests')))

export const lockedSettings = (locked: readonly TemplatePart[]): Setting[] => [...locked.flatMap((p) => PARTS[p].settings as readonly Setting[]), ...(holdsPlaces(locked) ? ['places' as const] : [])]
