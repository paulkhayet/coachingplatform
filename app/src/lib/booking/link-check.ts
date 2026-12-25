import 'server-only'
import { and, inArray, ne } from 'drizzle-orm'
import { unionAll } from 'drizzle-orm/pg-core'
import { adminDb } from '@/db/server'
import { businesses, oldBusinessLinks } from '@/db/schema'
import { SLUG_PATTERN, slugify } from '@/lib/validation'
import { isReservedSlug } from './links'

// Whether a booking link can be taken (D-077). Row-level security hides other people's accounts, so this
// asks the server's own connection. It gives nothing away: opening the link would show the same. A link
// someone used to have still brings their guests to them, so it counts as taken (D-099).

const inUse = (slugs: string[], exceptId?: string) => {
  const db = adminDb()
  return unionAll(
    db.select({ slug: businesses.slug }).from(businesses).where(and(inArray(businesses.slug, slugs), exceptId ? ne(businesses.id, exceptId) : undefined)),
    db.select({ slug: oldBusinessLinks.slug }).from(oldBusinessLinks).where(and(inArray(oldBusinessLinks.slug, slugs), exceptId ? ne(oldBusinessLinks.businessId, exceptId) : undefined)),
  )
}

/** Null when the link is free; otherwise what to tell the person. `exceptId` is the account already using it. */
export async function linkProblem(slug: string, exceptId?: string): Promise<string | null> {
  if (!SLUG_PATTERN.test(slug)) return 'Use 3–50 lowercase letters, numbers or dashes, starting and ending with a letter or number'
  if (isReservedSlug(slug)) return 'That link isn’t available. Try another.'
  return (await inUse([slug], exceptId)).length ? 'That link is already taken. Try another.' : null
}

/** A free link based on someone's name: paul-khayet, then paul-khayet-2 and so on. Blank if the name gives nothing to go on. */
export async function suggestLink(name: string): Promise<string> {
  const base = slugify(name).slice(0, 46).replace(/-+$/, '')
  if (!SLUG_PATTERN.test(base)) return ''
  const options = [base, ...Array.from({ length: 30 }, (_, i) => `${base}-${i + 2}`)].filter((s) => !isReservedSlug(s))
  const taken = new Set((await inUse(options)).map((r) => r.slug))
  return options.find((s) => !taken.has(s)) ?? ''
}
