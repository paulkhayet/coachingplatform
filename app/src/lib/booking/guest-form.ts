import 'server-only'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { findCode, type DiscountCode } from './discount-codes'
import { mayCall } from './hosting'
import { hasWebAddress, readOthers } from './others'
import { parseQuestions, readAnswers } from './questions'
import { guestBookingSchema } from './schemas'
import type { Host, PublicPage } from './server'

// Reads the form guests book with, on an event type's own page and on a client link (D-137).

/** Why a booking didn't go through. */
export const REASONS = {
  taken: 'Sorry, that time was just taken or is no longer available. Please choose another.',
  limit: 'You already have the most upcoming bookings one person can have here.',
  calendar: 'We can’t confirm times right now. Please try again in a few minutes.',
  payments: 'This can’t be booked online right now. Please contact the host.',
  sessions: 'There are no sessions left to book with this link.',
  code: 'Someone has just used that discount code for the last time, so nothing was booked. Take it off, or try another.',
}

/** The discount code they typed (D-171), or why it can't be used. Without a price there's nothing for one to do. */
export async function readCode(pub: PublicPage, formData: FormData, priceCents: number | null): Promise<{ discount?: DiscountCode; error?: string }> {
  const typed = String(formData.get('code') ?? '').trim()
  if (!typed || priceCents === null) return {}
  const code = await findCode(pub.business.id, typed)
  return 'found' in code ? { discount: code.found } : { error: code.problem }
}

/**
 * `known` is who it's for when the link already says so: then nothing the form says about that counts. `person` is who
 * they chose to meet, if they did (D-150).
 */
export function readGuestForm(pub: PublicPage, formData: FormData, { known, person }: { known?: { name: string; email: string }; person?: Host } = {}) {
  // Phone calls need a number to call (D-091).
  const byPhone = mayCall(pub.page, person ? [person] : pub.hosts)
  const values: Record<string, string | string[]> = {}
  for (const key of new Set(formData.keys())) {
    if (key === 'name' || key === 'email' || key === 'phone' || key === 'notes' || key === 'others' || key === 'code') values[key] = String(formData.get(key) ?? '')
    else if (key.startsWith('q_')) values[key] = formData.getAll(key).map(String)
  }
  const who = known ?? { name: String(values.name ?? ''), email: String(values.email ?? '') }
  const parsed = guestBookingSchema.safeParse({
    start: formData.get('start'),
    ...who,
    phone: byPhone ? (formData.get('phone') ?? '') : '',
    // Only pages that offer the note accept one (D-064).
    notes: pub.page.askNotes ? (formData.get('notes') ?? '') : '',
    timezone: formData.get('timezone') ?? '',
    website: formData.get('website') ?? '',
  })
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  if (byPhone && !values.phone) errors.phone = 'Enter your phone number'

  // People they're bringing, if the host lets them (D-101).
  const others = pub.page.allowOthers && !pub.page.places ? readOthers(String(formData.get('others') ?? ''), [who.email, pub.hostEmail]) : { emails: [] }
  if (others.error) errors.others = others.error
  else if (!known && others.emails.length && hasWebAddress(who.name)) errors.name = 'Enter your name without a web address, because the people you bring will see it'

  const { answers, errors: answerErrors } = readAnswers(parseQuestions(pub.page.questions), (n) => formData.getAll(n).map(String))
  Object.assign(errors, answerErrors)
  return { values, errors, guest: parsed.success && !Object.keys(errors).length ? parsed.data : null, answers, others: others.emails }
}
