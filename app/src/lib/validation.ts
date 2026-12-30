import { z } from 'zod'
import { isTimeZone } from './time-zones'

export { US_TIME_ZONES } from './time-zones'

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/

/** Turns a business name into a URL-safe link, matching the database check constraint. */
export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '')
}

// Trim before checking, so a pasted address with a stray space still works.
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
})

const newPassword = z.string().min(8, 'Use at least 8 characters').max(72, 'Use 72 characters or fewer')

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80, 'Keep your name under 80 characters'),
  email,
  password: newPassword,
})

export const newPasswordSchema = z.object({ password: newPassword })

export const businessNameSchema = z.string().trim().min(2, 'Enter your business name').max(80, 'Keep the name under 80 characters')

export const businessSchema = z.object({
  name: businessNameSchema,
  slug: z.string().trim().toLowerCase().regex(SLUG_PATTERN, 'Use 3–50 lowercase letters, numbers or dashes, starting and ending with a letter or number'),
  timezone: z.string().refine(isTimeZone, 'Choose a time zone'),
})

/** A personal account (D-077): the same three things, asked about a person. */
export const personalAccountSchema = businessSchema.extend({
  name: z.string().trim().min(2, 'Enter your name').max(80, 'Keep your name under 80 characters'),
})

export type FieldErrors = Partial<Record<string, string>>

/** First error message per field, for showing next to inputs. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    out[key] ??= issue.message
  }
  return out
}

/**
 * Only allow redirects to paths inside this app. Browsers treat `/\host` like `//host`, and drop tabs and line breaks
 * wherever they are, which makes `/<tab>/host` the same thing, so those are rejected too. An address can also have two of them.
 */
export function safeNext(next: unknown, fallback = '/app'): string {
  return typeof next === 'string' && /^\/(?!\/)[^\\\u0000-\u001f]*$/.test(next) ? next : fallback
}

export const emailLinkSchema = z.object({ email })

/** Where Supabase sends people back after Google sign-in or an email link. `via` lets /auth/confirm explain failures. */
export function authCallbackUrl(siteUrl: string, next: string | null | undefined, via?: 'google') {
  const params = new URLSearchParams({ next: safeNext(next) })
  if (via) params.set('via', via)
  return `${siteUrl}/auth/confirm?${params}`
}
