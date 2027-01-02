'use server'

import type { User } from '@supabase/supabase-js'
import { headers } from 'next/headers'
import { RedirectType, redirect } from 'next/navigation'
import { paymentPage, proOrder, teamOrder } from '@/lib/billing/checkout'
import { wantedPlan } from '@/lib/billing/wanted-plan'
import { linkProblem } from '@/lib/booking/link-check'
import { switchReadyMadeToMeet } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { noteSignUp } from '@/lib/company/visits'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { getUser, openWorkspace } from '@/lib/workspace'
import { createClient } from '@/lib/supabase/server'
import { businessSchema, fieldErrors, personalAccountSchema, type FieldErrors } from '@/lib/validation'

export interface OnboardingState {
  errors?: FieldErrors
  message?: string
  values?: Record<string, string>
}

/**
 * Someone who came to buy a plan (D-190) goes straight on to pay for it. Stripe's page takes this one's place in the
 * browser's history: going Back to a form that has already made the account would only confuse.
 */
async function payFor(formData: FormData, kind: 'pro' | 'team', account: { id: string; name: string }, user: User) {
  const wanted = wantedPlan({ plan: formData.get('plan'), team: formData.get('team') })
  if (wanted?.plan !== kind) return
  const order = wanted.plan === 'pro' ? proOrder(account.id) : teamOrder(account.id, wanted.size)
  redirect(await paymentPage(account, { email: user.email ?? '', name: (user.user_metadata?.full_name as string | undefined) || account.name }, order, true), RedirectType.replace)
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
  await payFor(formData, 'pro', { id, name: parsed.data.name }, user)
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
  if (typeof businessId === 'string') {
    await openWorkspace(businessId)
    if (user) await payFor(formData, 'team', { id: businessId, name: parsed.data.name }, user)
  }
  redirect('/app')
}
