'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { siteUrl } from '@/lib/env'
import { noteSignUp } from '@/lib/company/visits'
import { report } from '@/lib/report'
import { RESET_PASSWORD_PATH, signedInRecently } from '@/lib/recent-sign-in'
import { authCallbackUrl, emailLinkSchema, fieldErrors, newPasswordSchema, safeNext, signInSchema, signUpSchema, type FieldErrors } from '@/lib/validation'

export interface FormState {
  ok?: boolean
  errors?: FieldErrors
  message?: string
  values?: Record<string, string>
  /** They signed up, but never opened the link in their email. */
  unconfirmed?: boolean
}

/** Supabase sends each person one email a minute, and says how long is left. Any other limit is on everyone's together. */
const justSentOne = (error: { status?: number; message: string }) => error.status === 429 && /after \d+ seconds?/.test(error.message)

/** Where people wait for their confirmation email. `next` stays with them, for when they need another one. */
const waitFor = (email: string, next: string, again = false) => `/check-email?${new URLSearchParams({ ...(again && { again: '1' }), email, ...(next !== '/onboarding' && { next }) })}`

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get('email') ?? ''), password: String(formData.get('password') ?? '') }
  const parsed = signInSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: { email: raw.email } }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) {
    if (error.name === 'AuthRetryableFetchError') return { message: 'We couldn’t reach the sign-in service. Try again in a moment.', values: { email: raw.email } }
    if (error.code === 'email_not_confirmed') return { message: 'Confirm your email first, with the link we sent when you signed up.', unconfirmed: true, values: { email: raw.email } }
    return { message: 'That email and password don’t match.', values: { email: raw.email } }
  }
  redirect(safeNext(String(formData.get('next') ?? '')))
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = { fullName: String(formData.get('fullName') ?? ''), email: String(formData.get('email') ?? ''), password: String(formData.get('password') ?? '') }
  const parsed = signUpSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: { fullName: raw.fullName, email: raw.email } }
  // Usually onboarding; an invitation link sends people back to it instead (D-060).
  const next = safeNext(String(formData.get('next') ?? ''), '/onboarding')
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName }, emailRedirectTo: authCallbackUrl(siteUrl, next) },
  })
  if (error) {
    const values = { fullName: raw.fullName, email: raw.email }
    if (error.code === 'email_address_invalid') return { errors: { email: 'We can’t send email to that address. Check it for typos.' }, values }
    if (error.code === 'weak_password') return { errors: { password: 'Choose a stronger password.' }, values }
    if (error.code === 'user_already_exists') return { message: 'An account with that email already exists. Sign in instead.', values }
    if (justSentOne(error)) redirect(waitFor(parsed.data.email, next))
    // Nobody can sign up while this lasts, and they won't tell us.
    report('Creating an account failed', error)
    return { message: error.status === 429 ? 'We can’t send your confirmation email right now. Continue with Google instead, or try again in an hour.' : 'We couldn’t create your account. Try again in a moment.', values }
  }
  if (data.user) await noteSignUp(data.user.id)
  // With email confirmation on (recommended), there is no session until the link is clicked.
  if (!data.session) redirect(waitFor(parsed.data.email, next))
  redirect(next)
}

/** Sends the confirmation email again. Like the sign-in link, never says whether the account exists or is already confirmed. */
export async function resendConfirmation(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get('email') ?? '') }
  const parsed = emailLinkSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw }
  const next = safeNext(String(formData.get('next') ?? ''), '/onboarding')
  const supabase = await createClient()
  const { error } = await supabase.auth.resend({ type: 'signup', email: parsed.data.email, options: { emailRedirectTo: authCallbackUrl(siteUrl, next) } })
  if (error?.name === 'AuthRetryableFetchError') return { message: 'We couldn’t reach the sign-in service. Try again in a moment.', values: raw }
  if (error && justSentOne(error)) return { message: 'We only just sent one. Wait a minute, then try again.', values: raw }
  if (error && error.code !== 'email_address_invalid') {
    report('Sending a confirmation email again failed', error)
    return { message: 'We can’t send email right now. Try again in an hour.', values: raw }
  }
  redirect(waitFor(parsed.data.email, next, true))
}

/** Starts Google sign-in. New and returning people both use this; /app sends anyone without a business to onboarding. */
export async function signInWithGoogle(formData: FormData) {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: authCallbackUrl(siteUrl, String(formData.get('next') ?? ''), 'google') },
  })
  if (error || !data.url) redirect('/sign-in?error=oauth')
  redirect(data.url)
}

/** Emails a one-time sign-in link to an existing account. Never says whether the account exists. */
export async function sendSignInLink(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get('email') ?? '') }
  const parsed = emailLinkSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    // Accounts are created on the sign-up page, so every account starts with a name.
    options: { shouldCreateUser: false, emailRedirectTo: authCallbackUrl(siteUrl, String(formData.get('next') ?? '')) },
  })
  if (error?.name === 'AuthRetryableFetchError') return { message: 'We couldn’t reach the sign-in service. Try again in a moment.', values: raw }
  if (error?.status === 429) return { message: 'Too many sign-in emails. Wait a minute, then try again.', values: raw }
  // Any other error (including "no account with that email") still shows the same confirmation.
  redirect(`/check-email?kind=sign-in&email=${encodeURIComponent(parsed.data.email)}`)
}

/** Emails a link for choosing a new password (D-084). Like the sign-in link, never says whether the account exists. */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get('email') ?? '') }
  const parsed = emailLinkSchema.safeParse(raw)
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw }
  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: authCallbackUrl(siteUrl, RESET_PASSWORD_PATH) })
  if (error?.name === 'AuthRetryableFetchError') return { message: 'We couldn’t reach the sign-in service. Try again in a moment.', values: raw }
  if (error?.status === 429) return { message: 'Too many emails. Wait a minute, then try again.', values: raw }
  redirect(`/check-email?kind=reset&email=${encodeURIComponent(parsed.data.email)}`)
}

/** Saves a new password. Supabase then signs the account out everywhere else. */
export async function saveNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: String(formData.get('password') ?? '') })
  if (!parsed.success) return { errors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!signedInRecently(data?.claims.amr)) redirect('/forgot-password?error=link')
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (!error) return { ok: true }
  if (error.code === 'same_password') return { errors: { password: 'That’s already your password. Choose a different one.' } }
  if (error.code === 'weak_password') return { errors: { password: 'Choose a stronger password.' } }
  return { message: 'We couldn’t save your password. Try again in a moment.' }
}

export async function signOut(formData?: FormData) {
  const supabase = await createClient()
  await supabase.auth.signOut()
  // An invitation page signs the wrong account out and comes straight back (D-060).
  const next = formData?.get('next')
  redirect(typeof next === 'string' && next ? safeNext(next) : '/sign-in')
}
