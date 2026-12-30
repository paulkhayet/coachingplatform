'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { linkProblem } from '@/lib/booking/link-check'
import { switchReadyMadeToMeet } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { noteSignUp } from '@/lib/company/visits'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { BUSINESS_COOKIE, getUser } from '@/lib/workspace'
import { createClient } from '@/lib/supabase/server'
import { businessSchema, fieldErrors, personalAccountSchema, type FieldErrors } from '@/lib/validation'

export interface OnboardingState {
  errors?: FieldErrors
  message?: string
  values?: Record<string, string>
}

/** Opens a workspace the person just made (matters when they already belong to another one). */
async function openWorkspace(id: string) {
  (await cookies()).set(BUSINESS_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 })
}

const read = (formData: FormData) => ({ name: String(formData.get('name') ?? ''), slug: String(formData.get('slug') ?? ''), timezone: String(formData.get('timezone') ?? '') })

/**
 * While someone types their link: null when it's free, otherwise why not. The home page asks too (D-183), so people who
 * aren't signed in have a limit; past it, undefined says we don't know, and they find out once they've signed up.
 */
export async function checkLink(slug: string): Promise<string | null | undefined> {
  if (!(await getUser())) {
    const address = visitorAddress(await headers())
    if (address && !(await allow('linksPerAddress', address))) return undefined
  }
  return linkProblem(String(slug))
}

/** D-077: one step from signed up to a link that can be booked. The database makes everything together. */
export async function createPersonalAccount(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const user = await getUser()
  if (!user) redirect('/sign-in?next=/onboarding')
  const raw = read(formData)
  const parsed = personalAccountSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw }
  const supabase = await createClient()
  const own = () => supabase.from('businesses').select('id').eq('kind', 'personal').eq('created_by', user.id).maybeSingle<{ id: string }>()
  const existing = (await own()).data
  if (!existing) {
    const problem = await linkProblem(parsed.data.slug)
    if (problem) return { errors: { slug: problem }, values: raw }
  }
  let id = existing?.id
  if (!id) {
    const { data, error } = await supabase.rpc('create_personal_account', { p_name: parsed.data.name, p_slug: parsed.data.slug, p_timezone: parsed.data.timezone })
    if (error?.code === '42501') redirect('/sign-in?next=/onboarding')
    // Pressed twice: the first press made the account, so carry on to it.
    id = typeof data === 'string' ? data : (await own()).data?.id
    if (!id) {
      if (error?.code === '23505') return { errors: { slug: 'That link was just taken. Try another.' }, values: raw }
      if (error?.code === '22023') return { errors: { timezone: 'Choose a different time zone nearby.' }, values: raw }
      return { message: 'We couldn’t create your page. Try again in a moment.', values: raw }
    }
  }
  // Already connected through a business they work in: their meeting gets Google Meet links from the start.
  if (!existing && (await meetForHost({ id: user.id, email: user.email ?? '' })).connected) {
    await switchReadyMadeToMeet(user.id).catch((error) => report('Switching to Google Meet failed', error))
  }
  await noteSignUp(user.id)
  await openWorkspace(id)
  redirect('/onboarding/ready')
}

export async function createBusiness(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const raw = read(formData)
  const parsed = businessSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw }
  const problem = await linkProblem(parsed.data.slug)
  if (problem) return { errors: { slug: problem }, values: raw }
  const supabase = await createClient()
  const { data: businessId, error } = await supabase.rpc('create_business', { p_name: parsed.data.name, p_slug: parsed.data.slug, p_timezone: parsed.data.timezone })
  if (error) {
    if (error.code === '23505') return { errors: { slug: 'That link is already taken. Try another.' }, values: raw }
    if (error.code === '42501') redirect('/sign-in?next=/onboarding')
    return { message: 'We couldn’t create your business. Try again in a moment.', values: raw }
  }
  const user = await getUser()
  if (user) await noteSignUp(user.id)
  if (typeof businessId === 'string') await openWorkspace(businessId)
  redirect('/app')
}
