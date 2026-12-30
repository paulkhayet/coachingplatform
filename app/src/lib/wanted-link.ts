import { SLUG_PATTERN, slugify } from './validation'

// The link someone typed on the home page (D-183). It goes through signing up in the address, by email or with Google,
// and is waiting in the box where they choose one. Nothing is held for them: whether it's free is checked again there.

/** The link in an address, tidied up. Blank when there isn't one we could use. */
export function wantedLink(typed: unknown): string {
  const slug = typeof typed === 'string' ? slugify(typed.trim()) : ''
  return SLUG_PATTERN.test(slug) ? slug : ''
}

/** Where to go after signing up to get it. */
export function onboardingFor(typed: unknown): string | undefined {
  const link = wantedLink(typed)
  return link ? `/onboarding?link=${link}` : undefined
}

/** The same link, found again in where they're going. */
export const linkIn = (next: string | undefined): string => wantedLink(next?.match(/^\/onboarding\?link=([a-z0-9-]+)$/)?.[1])
