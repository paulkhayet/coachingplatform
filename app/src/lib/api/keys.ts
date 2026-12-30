import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { and, count, desc, eq, isNull, lt, or } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { apiKeys, businesses, profiles, webhooks } from '@/db/schema'
import { openTo } from '@/lib/open-to'

// The keys Zapier connects with (D-176). A key is for one account, and lets whoever has it hear about that account's bookings.
// We keep only a fingerprint of it, so nobody can read one back, us included.

export const MAX_KEYS = 10
const SHAPE = /^sfk_[A-Za-z0-9_-]{43}$/
const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex')

/**
 * Whether to show Zapier to someone. It stays out of sight until our app is published there, except for the addresses in
 * ZAPIER_TESTERS: whoever builds it, and Zapier's own reviewers. ZAPIER_OPEN=true shows it to everyone (docs/ZAPIER.md).
 */
export const zapierFor = (email: string) => openTo(email, { open: process.env.ZAPIER_OPEN, testers: process.env.ZAPIER_TESTERS })

/** Makes a key. This is the only time it can be read. */
export async function makeKey(businessId: string, createdBy: string): Promise<string | 'full'> {
  const db = adminDb()
  const [{ n }] = await db.select({ n: count() }).from(apiKeys).where(eq(apiKeys.businessId, businessId))
  if (n >= MAX_KEYS) return 'full'
  const key = `sfk_${randomBytes(32).toString('base64url')}`
  await db.insert(apiKeys).values({ businessId, createdBy, hash: fingerprint(key), ending: key.slice(-4) })
  return key
}

/** An account's keys, with who made each and how many Zaps are listening with it. */
export async function keysFor(businessId: string) {
  return adminDb()
    .select({ id: apiKeys.id, ending: apiKeys.ending, createdAt: apiKeys.createdAt, lastUsedAt: apiKeys.lastUsedAt, by: profiles.fullName, zaps: count(webhooks.id) })
    .from(apiKeys).innerJoin(profiles, eq(profiles.id, apiKeys.createdBy)).leftJoin(webhooks, and(eq(webhooks.apiKeyId, apiKeys.id), isNull(webhooks.offAt)))
    .where(eq(apiKeys.businessId, businessId)).groupBy(apiKeys.id, profiles.fullName).orderBy(desc(apiKeys.createdAt))
}

/** Ends a key at once, with everything it was listening to. */
export const deleteKey = (businessId: string, id: string) => adminDb().delete(apiKeys).where(and(eq(apiKeys.id, id), eq(apiKeys.businessId, businessId)))

export interface KeyHolder { keyId: string; userId: string; business: { id: string; name: string; timezone: string } }

/** Whose key this is, from a request's "Authorization: Bearer …". */
export async function holderOf(request: Request, now = new Date()): Promise<KeyHolder | null> {
  const key = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!key || !SHAPE.test(key)) return null
  const db = adminDb()
  const [found] = await db.select({ keyId: apiKeys.id, userId: apiKeys.createdBy, business: { id: businesses.id, name: businesses.name, timezone: businesses.timezone } })
    .from(apiKeys).innerJoin(businesses, eq(businesses.id, apiKeys.businessId)).where(eq(apiKeys.hash, fingerprint(key))).limit(1)
  if (!found) return null
  // Close enough to say when it was last used, without writing on every request.
  await db.update(apiKeys).set({ lastUsedAt: now }).where(and(eq(apiKeys.id, found.keyId), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, new Date(now.getTime() - 5 * 60_000)))))
  return found
}
