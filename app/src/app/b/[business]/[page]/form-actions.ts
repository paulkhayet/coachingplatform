'use server'

import { headers } from 'next/headers'
import { bookingPath } from '@/lib/booking/links'
import { parseQuestions, readAnswers } from '@/lib/booking/questions'
import { findPublicForm, sendGuest } from '@/lib/booking/routing-forms'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { movedLink } from '@/lib/booking/server'
import { countFormStart } from '@/lib/booking/visits'
import { siteUrl } from '@/lib/env'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { visitorId } from '@/lib/workspace'

export interface AnswerState {
  errors?: FieldErrors
  message?: string
  /** What the guest answered, so the form can fill itself in again after a mistake. */
  values?: Record<string, string | string[]>
  /** Where they go: a booking page of ours, someone's web page, or nowhere, with a message to read. */
  next?: { path: string } | { url: string } | { text: string }
}

const contact = guestBookingSchema.pick({ name: true, email: true, website: true })

/** Takes a guest's answers and says where they go next (D-165). */
export async function sendAnswers(businessSlug: string, slug: string, embedded: boolean, _prev: AnswerState, formData: FormData): Promise<AnswerState> {
  const moved = await movedLink(businessSlug, slug)
  const found = await findPublicForm(moved?.business ?? businessSlug, moved?.page ?? slug)
  if (!found) return { message: 'This form isn’t here any more.' }
  const { form, business } = found
  const values: Record<string, string | string[]> = {}
  for (const field of new Set(formData.keys())) if (field === 'name' || field === 'email') values[field] = String(formData.get(field)); else if (field.startsWith('q_')) values[field] = formData.getAll(field).map(String)
  const typed = { name: String(formData.get('name') ?? ''), email: String(formData.get('email') ?? '') }
  const who = contact.safeParse({ ...typed, website: formData.get('website') ?? '' })
  const { answers, errors: wrong } = readAnswers(parseQuestions(form.questions), (name) => formData.getAll(name).map(String))
  const errors: FieldErrors = { ...(form.askContact && !who.success && fieldErrors(who.error)), ...wrong }
  if (Object.keys(errors).length) return { errors, values, message: errors.website }
  try {
    const sent = await headers()
    const address = visitorAddress(sent)
    if ((address && !(await allow('answersPerAddress', address))) || !(await allow('answersPerForm', form.id))) return { message: 'This form is getting a lot of answers right now. Please try again in an hour.', values }
    // For the form's results (D-166). They're worth less than the guest's answers, so nothing waits on them working.
    const startId = await visitorId().then((userId) => countFormStart({ businessId: business.id, formId: form.id }, { headers: sent, userId })).catch((error) => { report('Counting a form failed', error); return null })
    // Details that came with the link go along too. Without them the booking page asks.
    const to = await sendGuest(found, who.success ? { name: who.data.name, email: who.data.email } : { name: '', email: '' }, answers, startId)
    if (to.kind === 'message') return { next: { text: to.text } }
    if (to.kind === 'url') return { next: { url: to.url } }
    // Only event types can be shown inside other websites.
    if (to.kind === 'home') return { next: embedded ? { url: `${siteUrl}${bookingPath(business.slug)}` } : { path: bookingPath(business.slug) } }
    const query = to.token ? `?form=${to.token}` : ''
    return { next: { path: `${embedded ? `/embed/${business.slug}/${to.slug}` : bookingPath(business.slug, to.slug)}${query}` } }
  } catch (error) {
    report('A routing form failed', error)
    return { message: 'Something went wrong. Please try again.', values }
  }
}
