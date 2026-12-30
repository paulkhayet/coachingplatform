import 'server-only'
import { and, asc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookings, calendarAccounts, calendarAccountTokens, googleCalendarConnections, memberships, profiles, type CalendarProvider } from '@/db/schema'
import { reconnectCalendarEmail } from '@/lib/booking/emails'
import { decryptSecret, encryptSecret } from '@/lib/crypto'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { report } from '@/lib/report'
import { INTEGRATIONS_PATH } from '@/lib/settings-paths'
import { PROVIDER_NAMES } from './names'

// The calendar accounts people have connected (D-177). They belong to the person and serve every business they work with
// (D-057). Talking to each kind is up to lib/google and lib/microsoft; anything about bookings goes through ./index.

export type CalendarAccount = typeof calendarAccounts.$inferSelect

export const MAX_ACCOUNTS = 6
const encryptionKey = () => process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? ''

/** Everything someone has connected, in the order they did. */
export const accountsOf = (userId: string): Promise<CalendarAccount[]> =>
  adminDb().select().from(calendarAccounts).where(eq(calendarAccounts.userId, userId)).orderBy(asc(calendarAccounts.createdAt), asc(calendarAccounts.id))

/** Like accountsOf, but a database failure is reported instead of breaking the page. */
export async function lookupAccounts(userId: string): Promise<{ accounts: CalendarAccount[]; failed: boolean }> {
  try {
    return { accounts: await accountsOf(userId), failed: false }
  } catch (error) {
    report('Looking up connected calendars failed', error)
    return { accounts: [], failed: true }
  }
}

export const hasActive = (accounts: CalendarAccount[], provider?: CalendarProvider) => accounts.some((a) => a.status === 'active' && (!provider || a.provider === provider))

/**
 * Connects an account, or connects it again. The first one gets their bookings. One that was there already keeps the
 * choices made for it. 'full' when they have as many as they can.
 */
export async function saveAccount(input: { userId: string; provider: CalendarProvider; accountId: string; email: string; scopes: string[]; refreshToken: string; mainCalendarId: string }): Promise<'connected' | 'full'> {
  const sealed = encryptSecret(input.refreshToken, encryptionKey())
  const id = await adminDb().transaction(async (tx) => {
    // One at a time for each person, so two at once can't both be the first, or the seventh.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('calendar-accounts'), hashtext(${input.userId}))`)
    const there = await tx.select({ id: calendarAccounts.id, provider: calendarAccounts.provider, accountId: calendarAccounts.accountId, destination: calendarAccounts.destinationCalendarId }).from(calendarAccounts).where(eq(calendarAccounts.userId, input.userId))
    const known = there.some((a) => a.provider === input.provider && a.accountId === input.accountId)
    if (!known && there.length >= MAX_ACCOUNTS) return null
    const now = { email: input.email, scopes: input.scopes, status: 'active' as const, lastError: null }
    const [saved] = await tx.insert(calendarAccounts).values({
      userId: input.userId, provider: input.provider, accountId: input.accountId, ...now,
      // Start simple: busy times from its main calendar. They can change this, and where bookings go.
      busyCalendarIds: [input.mainCalendarId],
      destinationCalendarId: there.some((a) => a.destination) ? null : input.mainCalendarId,
    }).onConflictDoUpdate({ target: calendarAccounts.id, set: { ...now, updatedAt: sql`now()` } }).returning({ id: calendarAccounts.id })
    await tx.insert(calendarAccountTokens).values({ calendarAccountId: saved.id, refreshTokenCiphertext: sealed }).onConflictDoUpdate({ target: calendarAccountTokens.calendarAccountId, set: { refreshTokenCiphertext: sealed, updatedAt: sql`now()` } })
    return saved.id
  })
  if (!id) return 'full'
  forgetAccessToken(id)
  // Changes that were waiting for this go through at the next run (D-092).
  await adminDb().update(bookings).set({ calendarRetryAt: sql`now()` }).where(and(eq(bookings.hostUserId, input.userId), isNotNull(bookings.calendarRetryAt)))
  return 'connected'
}

/** What to check on each account given, and the one calendar bookings go to. */
export async function saveCalendarChoices(userId: string, busy: Map<string, string[]>, destination: { accountId: string; calendarId: string }) {
  await adminDb().transaction(async (tx) => {
    const mine = eq(calendarAccounts.userId, userId)
    // Only one account can have it, so clear it first.
    await tx.update(calendarAccounts).set({ destinationCalendarId: null, updatedAt: sql`now()` }).where(and(mine, ne(calendarAccounts.id, destination.accountId)))
    await tx.update(calendarAccounts).set({ destinationCalendarId: destination.calendarId, updatedAt: sql`now()` }).where(and(mine, eq(calendarAccounts.id, destination.accountId)))
    for (const [id, busyCalendarIds] of busy) await tx.update(calendarAccounts).set({ busyCalendarIds, updatedAt: sql`now()` }).where(and(mine, eq(calendarAccounts.id, id)))
  })
}

/** Forgets an account and its token. If bookings went there, they go to the next one from now on. Returns its token, to give back. */
export async function removeAccount(account: CalendarAccount, mainCalendarId: (provider: CalendarProvider) => string): Promise<string | null> {
  const db = adminDb()
  const [stored] = await db.select().from(calendarAccountTokens).where(eq(calendarAccountTokens.calendarAccountId, account.id)).limit(1)
  await db.transaction(async (tx) => {
    await tx.delete(calendarAccounts).where(eq(calendarAccounts.id, account.id))
    if (account.provider === 'google') await tx.delete(googleCalendarConnections).where(and(eq(googleCalendarConnections.userId, account.userId), eq(googleCalendarConnections.googleSub, account.accountId)))
    if (!account.destinationCalendarId) return
    const left = await tx.select().from(calendarAccounts).where(eq(calendarAccounts.userId, account.userId)).orderBy(asc(calendarAccounts.createdAt), asc(calendarAccounts.id))
    const next = left.find((a) => a.status === 'active') ?? left[0]
    if (next) await tx.update(calendarAccounts).set({ destinationCalendarId: mainCalendarId(next.provider), updatedAt: sql`now()` }).where(eq(calendarAccounts.id, next.id))
  })
  forgetAccessToken(account.id)
  try {
    return stored ? decryptSecret(stored.refreshTokenCiphertext, encryptionKey()) : null
  } catch {
    return null
  }
}

/**
 * They won't let us in any more. No times are offered until it's fixed (an unknown time isn't a free one),
 * so tell the person by email too, once (D-079).
 */
export async function markNeedsReconnect(id: string, reason: string) {
  const [broken] = await adminDb().update(calendarAccounts).set({ status: 'needs_reconnect', lastError: reason.slice(0, 300), updatedAt: sql`now()` })
    .where(and(eq(calendarAccounts.id, id), eq(calendarAccounts.status, 'active'))).returning()
  if (!broken) return
  const [person] = await adminDb().select({ name: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.id, broken.userId)).limit(1)
  if (!person?.email) return
  const several = (await accountsOf(broken.userId)).length > 1
  await sendEmail(person.email, reconnectCalendarEmail({ name: person.name, provider: broken.provider, account: several ? broken.email : undefined, blocks: broken.busyCalendarIds.length > 0, url: `${siteUrl}${INTEGRATIONS_PATH}` }))
}

// ── Access tokens ────────────────────────────────────────────────────────────────────────────────────
// They last about an hour; keep them in memory for the life of this server instance.

const accessTokens = new Map<string, { token: string; expiresAt: number }>()
export const forgetAccessToken = (id: string) => { accessTokens.delete(id) }

/** They said the refresh token is no good (revoked, expired, password changed). */
export class ReconnectNeeded extends Error {}

/** A way in to an account. `refresh` asks its provider for one, and says if there's a new refresh token to keep. */
export async function accessTokenFor(id: string, refresh: (refreshToken: string) => Promise<{ token: string; expiresIn: number; refreshToken?: string }>, revoked: string): Promise<string> {
  const cached = accessTokens.get(id)
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  const [row] = await adminDb().select().from(calendarAccountTokens).where(eq(calendarAccountTokens.calendarAccountId, id)).limit(1)
  if (!row) throw new ReconnectNeeded('No stored token')
  try {
    const fresh = await refresh(decryptSecret(row.refreshTokenCiphertext, encryptionKey()))
    if (fresh.refreshToken) await adminDb().update(calendarAccountTokens).set({ refreshTokenCiphertext: encryptSecret(fresh.refreshToken, encryptionKey()), updatedAt: sql`now()` }).where(eq(calendarAccountTokens.calendarAccountId, id))
    accessTokens.set(id, { token: fresh.token, expiresAt: Date.now() + fresh.expiresIn * 1000 })
    return fresh.token
  } catch (error) {
    if (error instanceof ReconnectNeeded) await markNeedsReconnect(id, revoked)
    throw error
  }
}

// ── Who has what ─────────────────────────────────────────────────────────────────────────────────────

/** Which of these memberships' people have no working account of this kind (not connected, or needs reconnecting). */
export async function withoutAccount(membershipIds: string[], provider: CalendarProvider): Promise<string[]> {
  if (membershipIds.length === 0) return []
  const rows = await adminDb()
    .select({ name: profiles.fullName, email: profiles.email, connected: sql<boolean>`exists (select 1 from public.calendar_accounts a where a.user_id = ${memberships.userId} and a.provider = ${provider} and a.status = 'active')` })
    .from(memberships).leftJoin(profiles, eq(profiles.id, memberships.userId)).where(inArray(memberships.id, membershipIds))
  return rows.filter((r) => !r.connected).map((r) => r.name ?? r.email ?? 'Someone')
}

/** What the calendar with a booking on it is called. One that's been disconnected since doesn't have a name any more. */
export async function calendarNameOf(accountId: string | null): Promise<string> {
  // From before there could be several accounts (D-177), when it was always Google.
  if (!accountId) return PROVIDER_NAMES.google
  const [row] = await adminDb().select({ provider: calendarAccounts.provider }).from(calendarAccounts).where(eq(calendarAccounts.id, accountId)).limit(1)
  return row ? PROVIDER_NAMES[row.provider] : 'the host’s calendar'
}
