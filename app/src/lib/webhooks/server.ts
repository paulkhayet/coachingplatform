import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, arrayContains, asc, count, desc, eq, inArray, isNotNull, isNull, lt, lte } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { businesses, memberships, profiles, webhookDeliveries, webhooks, type WebhookEvent } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { webhookOffEmail } from '@/lib/booking/emails'
import { decryptSecret, encryptSecret } from '@/lib/crypto'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { inBackground, report } from '@/lib/report'
import { INTEGRATIONS_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import { bookingRecord, sampleRecord, type EventBody } from './payload'
import { post, type Answer } from './post'
import { newSecret, signature } from './sign'

// Webhooks (D-175): telling a business's own software when something is booked, moved or cancelled. What there is to say is
// written down first and sent straight after, without the guest waiting. Anything that doesn't get through is tried again for
// about three days, and an address that hasn't answered once in all that time is turned off.

export type Webhook = typeof webhooks.$inferSelect
type Delivery = typeof webhookDeliveries.$inferSelect

export const MAX_WEBHOOKS = 20
/** Zaps listening at once, for one account. */
export const MAX_ZAPS = 100
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** How long after each try the next one comes. The schedule runs every 15 minutes, so these are at the soonest. */
const RETRY_AFTER = [5 * MINUTE, 30 * MINUTE, 2 * HOUR, 5 * HOUR, 10 * HOUR, 14 * HOUR, 20 * HOUR, 24 * HOUR]
/** Nothing has got through for this long. */
export const GIVE_UP_MS = 3 * DAY
/** Longer than sending can take, so the schedule doesn't send what's being sent now. */
const HELD_MS = 5 * MINUTE
const KEEP_LOG_MS = 30 * DAY

const master = () => process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? ''
export const secretOf = (hook: Pick<Webhook, 'secret'>) => decryptSecret(hook.secret, master())

// ── Setting them up ──────────────────────────────────────────────────────────────────────────────────

/** The ones people set up themselves. Zapier's belong to its key (D-176), and are turned on and off over there. */
const byHand = isNull(webhooks.apiKeyId)

export const webhooksFor = (businessId: string) => adminDb().select().from(webhooks).where(and(eq(webhooks.businessId, businessId), byHand)).orderBy(asc(webhooks.createdAt))

export async function webhookById(id: string): Promise<Webhook | null> {
  return (await adminDb().select().from(webhooks).where(and(eq(webhooks.id, id), byHand)).limit(1))[0] ?? null
}

export async function addWebhook(businessId: string, createdBy: string, url: string, events: WebhookEvent[]): Promise<Webhook | 'full'> {
  const db = adminDb()
  const [{ n }] = await db.select({ n: count() }).from(webhooks).where(and(eq(webhooks.businessId, businessId), byHand))
  if (n >= MAX_WEBHOOKS) return 'full'
  return (await db.insert(webhooks).values({ businessId, createdBy, url, events, secret: encryptSecret(newSecret(), master()) }).returning())[0]
}

/** One that Zapier asks for with a key: each Zap has its own (D-176). */
export async function addKeyWebhook(who: { keyId: string; userId: string; businessId: string }, url: string, event: WebhookEvent): Promise<Webhook | 'full'> {
  const db = adminDb()
  const [{ n }] = await db.select({ n: count() }).from(webhooks).where(and(eq(webhooks.businessId, who.businessId), isNotNull(webhooks.apiKeyId)))
  if (n >= MAX_ZAPS) return 'full'
  return (await db.insert(webhooks).values({ businessId: who.businessId, createdBy: who.userId, apiKeyId: who.keyId, url, events: [event], secret: encryptSecret(newSecret(), master()) }).returning())[0]
}

export const removeKeyWebhook = (keyId: string, id: string) => adminDb().delete(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.apiKeyId, keyId)))

/** Turns one on again with a clean slate, or off. What was waiting to be sent is dropped when it's turned off. */
export async function setWebhookOn(id: string, on: boolean) {
  if (!on) return turnOff(id, 'asked')
  await adminDb().update(webhooks).set({ offAt: null, offReason: null, failingSince: null }).where(eq(webhooks.id, id))
}

export const recentDeliveries = (webhookId: string, limit = 25) => adminDb().select().from(webhookDeliveries).where(eq(webhookDeliveries.webhookId, webhookId)).orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id)).limit(limit)

// ── Telling them ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Tells a business's software about a booking. Never throws, and nobody waits for an answer: telling software matters less
 * than the booking.
 */
export async function tellSoftware(event: WebhookEvent, bookingId: string, now = new Date()) {
  try {
    const found = await bookingRecord(bookingId, event === 'booking.cancelled' ? 'cancelled' : 'confirmed')
    if (!found) return
    const db = adminDb()
    const hooks = await db.select().from(webhooks).where(and(eq(webhooks.businessId, found.businessId), isNull(webhooks.offAt), arrayContains(webhooks.events, [event])))
    if (!hooks.length) return
    const waiting = await db.insert(webhookDeliveries).values(hooks.map((h) => {
      const id = randomUUID()
      const body: EventBody = { id, type: event, created_at: now.toISOString(), booking: found.record }
      return { id, webhookId: h.id, event, about: found.record.guest.name, body: JSON.stringify(body), createdAt: now, nextTryAt: new Date(now.getTime() + HELD_MS) }
    })).returning()
    inBackground('Sending webhooks failed', Promise.all(waiting.map((d) => attempt(d, hooks.find((h) => h.id === d.webhookId)!))))
  } catch (error) {
    report('Telling a business’s software about a booking failed', error)
  }
}

const headers = (hook: Webhook, id: string, body: string, now: Date) => {
  const seconds = Math.floor(now.getTime() / 1000)
  return { 'webhook-id': id, 'webhook-timestamp': String(seconds), 'webhook-signature': signature(secretOf(hook), id, seconds, body) }
}

/** Sends one, and notes how it went. Returns whether it got through. */
async function attempt(d: Delivery, hook: Webhook, now = new Date()): Promise<boolean> {
  const db = adminDb()
  const answer = await post(hook.url, headers(hook, d.id, d.body!, now), d.body!)
  const attempts = d.attempts + 1
  const mine = eq(webhookDeliveries.id, d.id)
  if (answer.ok) {
    await db.update(webhookDeliveries).set({ attempts, body: null, nextTryAt: null, deliveredAt: now, lastError: null }).where(mine)
    await db.update(webhooks).set({ failingSince: null }).where(and(eq(webhooks.id, hook.id), isNotNull(webhooks.failingSince)))
    return true
  }
  const wait = RETRY_AFTER[attempts - 1]
  await db.update(webhookDeliveries).set({ attempts, lastError: answer.error, ...(wait ? { nextTryAt: new Date(now.getTime() + wait) } : { nextTryAt: null, body: null }) }).where(mine)
  await db.update(webhooks).set({ failingSince: now }).where(and(eq(webhooks.id, hook.id), isNull(webhooks.failingSince)))
  // 410 is how software says it doesn't want these any more.
  if (answer.code === 410) await turnOff(hook.id, 'gone', now)
  else {
    const [{ since }] = await db.select({ since: webhooks.failingSince }).from(webhooks).where(eq(webhooks.id, hook.id)).then((r) => (r.length ? r : [{ since: null }]))
    if (since && since.getTime() <= now.getTime() - GIVE_UP_MS) await turnOff(hook.id, 'failing', now)
  }
  return false
}

/** Turns one off, once, and tells whoever set it up unless they did it themselves. */
async function turnOff(id: string, why: NonNullable<Webhook['offReason']>, now = new Date()) {
  const db = adminDb()
  const [hook] = await db.update(webhooks).set({ offAt: now, offReason: why }).where(and(eq(webhooks.id, id), isNull(webhooks.offAt))).returning()
  if (!hook) return
  await db.update(webhookDeliveries).set({ nextTryAt: null, body: null }).where(and(eq(webhookDeliveries.webhookId, id), isNotNull(webhookDeliveries.nextTryAt)))
  if (why === 'asked') return
  if (hook.apiKeyId) await db.delete(webhooks).where(eq(webhooks.id, id))
  // Zapier says this when a Zap is turned off, so there's nothing to tell anyone.
  if (hook.apiKeyId && why === 'gone') return
  // Whoever set it up may have left since, and then it's the owner's.
  const people = await db.select({ id: profiles.id, name: profiles.fullName, email: profiles.email, role: memberships.role, business: businesses.name }).from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.userId)).innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.businessId, hook.businessId), eq(memberships.status, 'active'), inArray(memberships.role, ['owner', 'admin'])))
  const to = people.find((p) => p.id === hook.createdBy) ?? people.find((p) => p.role === 'owner')
  if (to?.email) await sendEmail(to.email, webhookOffEmail({ name: to.name, businessName: to.business, address: new URL(hook.url).host, gone: why === 'gone', zap: Boolean(hook.apiKeyId), url: `${siteUrl}${hook.apiKeyId ? `${INTEGRATIONS_PATH}#zapier` : `${WEBHOOKS_PATH}/${hook.id}`}` }), { idempotencyKey: `webhook-off:${hook.id}:${now.getTime()}` })
}

const PER_RUN = 300
const AT_ONCE = 10
const RUN_MS = 20_000

/**
 * Sends what's due again, and clears the old list. Each one is claimed first, so two runs never send the same one at once.
 * An address that fails has its others left for the next run, so one that's down can't hold up everyone else's.
 */
export async function sendWebhooks(now = new Date()) {
  const result = { sent: 0, failed: 0 }
  const db = adminDb()
  const due = and(isNotNull(webhookDeliveries.nextTryAt), lte(webhookDeliveries.nextTryAt, now))
  const waiting = await db.select({ id: webhookDeliveries.id, hook: webhooks }).from(webhookDeliveries).innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.webhookId)).where(due).orderBy(webhookDeliveries.nextTryAt, webhookDeliveries.id).limit(PER_RUN)
  const down = new Set<string>()
  const stopAt = Date.now() + RUN_MS
  for (let i = 0; i < waiting.length && Date.now() < stopAt; i += AT_ONCE) {
    await Promise.all(waiting.slice(i, i + AT_ONCE).map(async ({ id, hook }) => {
      if (down.has(hook.id)) return
      const [d] = await db.update(webhookDeliveries).set({ nextTryAt: new Date(now.getTime() + HELD_MS) }).where(and(eq(webhookDeliveries.id, id), due)).returning()
      if (!d) return
      if (await attempt(d, hook, now)) result.sent++
      else {
        result.failed++
        down.add(hook.id)
      }
    }))
  }
  await db.delete(webhookDeliveries).where(lt(webhookDeliveries.createdAt, new Date(now.getTime() - KEEP_LOG_MS)))
  return result
}

/** Sends a made-up booking, to see whether it arrives. It isn't tried again, and doesn't count as failing. */
export async function testWebhook(hook: Webhook, now = new Date()): Promise<Answer> {
  const id = randomUUID()
  const type = hook.events[0]
  const body = JSON.stringify({ id, type, created_at: now.toISOString(), test: true, booking: await sampleRecord(hook.businessId, type === 'booking.cancelled', now) })
  return post(hook.url, headers(hook, id, body, now), body)
}

/** Whether an account's plan has webhooks. Ones it already has keep working if the plan ends, as other things do (D-072). */
export const hasWebhooks = async (businessId: string) => (await workspacePlan(businessId)).limits.webhooks
