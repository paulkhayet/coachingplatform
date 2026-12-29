import 'server-only'
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookings, googleCalendarConnections, googleCalendarTokens, memberships, profiles } from '@/db/schema'
import { decryptSecret, encryptSecret } from '@/lib/crypto'
import { reconnectCalendarEmail } from '@/lib/booking/emails'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { openTo } from '@/lib/open-to'
import { report } from '@/lib/report'
import { INTEGRATIONS_PATH } from '@/lib/settings-paths'

// Server-side Google Calendar access. A connection belongs to a person and serves every business they
// work with (D-057). Plain HTTPS calls to Google's REST APIs.

const clientId = process.env.GOOGLE_CLIENT_ID ?? ''
const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? ''
const encryptionKey = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? ''

export const isGoogleCalendarConfigured = Boolean(clientId && clientSecret && encryptionKey)
export const googleClientId = clientId
export const googleRedirectUri = `${siteUrl}/api/google/callback`

export function calendarAllowed(email: string) {
  return openTo(email, { open: process.env.GOOGLE_CALENDAR_OPEN, testers: process.env.GOOGLE_CALENDAR_TESTERS })
}

/** Google said the refresh token is no good (revoked, expired, password changed). */
export class GoogleReconnectNeeded extends Error {}

/** Google Calendar answered, but not with a yes. */
export class GoogleCalendarError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

interface TokenResponse {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope: string
  id_token?: string
  error?: string
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }),
    cache: 'no-store',
  })
  const json = (await res.json().catch(() => ({}))) as TokenResponse & { error_description?: string }
  if (!res.ok) {
    if (json.error === 'invalid_grant') throw new GoogleReconnectNeeded(json.error_description ?? 'invalid_grant')
    throw new Error(`Google token request failed: ${res.status} ${json.error ?? ''}`)
  }
  return json
}

export function exchangeCode(code: string, codeVerifier: string) {
  return tokenRequest({ grant_type: 'authorization_code', code, code_verifier: codeVerifier, redirect_uri: googleRedirectUri })
}

/** Revoke our access at Google (best effort; the coach can also do it in their Google account). */
export async function revokeToken(token: string) {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  }).catch(() => undefined)
}

// ── Stored connections ───────────────────────────────────────────────────────────────────────────────

export async function saveConnection(input: {
  userId: string
  googleEmail: string
  googleSub: string
  scopes: string[]
  refreshToken: string
  busyCalendarIds: string[]
  destinationCalendarId: string | null
}) {
  const sealed = encryptSecret(input.refreshToken, encryptionKey)
  const fields = {
    googleEmail: input.googleEmail,
    googleSub: input.googleSub,
    scopes: input.scopes,
    busyCalendarIds: input.busyCalendarIds,
    destinationCalendarId: input.destinationCalendarId,
    status: 'active',
    lastError: null,
    updatedAt: sql`now()`,
  }
  await adminDb().transaction(async (tx) => {
    await tx.insert(googleCalendarConnections).values({ userId: input.userId, ...fields }).onConflictDoUpdate({ target: googleCalendarConnections.userId, set: fields })
    await tx
      .insert(googleCalendarTokens)
      .values({ userId: input.userId, refreshTokenCiphertext: sealed })
      .onConflictDoUpdate({ target: googleCalendarTokens.userId, set: { refreshTokenCiphertext: sealed, updatedAt: sql`now()` } })
  })
  // Changes that were waiting for this go through at the next run (D-092).
  await adminDb().update(bookings).set({ calendarRetryAt: sql`now()` }).where(and(eq(bookings.hostUserId, input.userId), isNotNull(bookings.calendarRetryAt)))
  accessTokens.delete(input.userId)
}

export async function getConnection(userId: string) {
  const [row] = await adminDb().select().from(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId)).limit(1)
  return row
}

/** Whether someone can offer Google Meet, and whether their bookings would get a link right now (D-078). */
export async function meetForHost(user: { id: string; email: string }) {
  const available = isGoogleCalendarConfigured && calendarAllowed(user.email)
  return { available, connected: available && (await lookupConnection(user.id)).connection?.status === 'active' }
}

/** Which of these memberships' people can't get Google Meet links right now (not connected, or needs reconnecting). */
export async function withoutGoogleCalendar(membershipIds: string[]): Promise<string[]> {
  if (membershipIds.length === 0) return []
  const rows = await adminDb()
    .select({ name: profiles.fullName, email: profiles.email, status: googleCalendarConnections.status })
    .from(memberships)
    .leftJoin(profiles, eq(profiles.id, memberships.userId))
    .leftJoin(googleCalendarConnections, eq(googleCalendarConnections.userId, memberships.userId))
    .where(inArray(memberships.id, membershipIds))
  return rows.filter((r) => r.status !== 'active').map((r) => r.name ?? r.email ?? 'Someone')
}

/** Like getConnection, but a database failure is reported instead of breaking the page. */
export async function lookupConnection(userId: string): Promise<{ connection?: Awaited<ReturnType<typeof getConnection>>; failed: boolean }> {
  try {
    return { connection: await getConnection(userId), failed: false }
  } catch (error) {
    report('Looking up the Google Calendar connection failed', error)
    return { failed: true }
  }
}

export async function updateCalendarChoices(userId: string, busyCalendarIds: string[], destinationCalendarId: string | null) {
  await adminDb().update(googleCalendarConnections).set({ busyCalendarIds, destinationCalendarId, updatedAt: sql`now()` }).where(eq(googleCalendarConnections.userId, userId))
}

/** Forget the connection and revoke our access at Google. */
export async function disconnect(userId: string) {
  const [token] = await adminDb().select().from(googleCalendarTokens).where(eq(googleCalendarTokens.userId, userId)).limit(1)
  if (token) {
    try {
      await revokeToken(decryptSecret(token.refreshTokenCiphertext, encryptionKey))
    } catch {
      // Revoking is a courtesy; deleting our copy is what matters.
    }
  }
  await adminDb().delete(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId))
  accessTokens.delete(userId)
}

/**
 * Google won't let us in any more. No times are offered until it's fixed (an unknown time isn't a free one),
 * so tell the person by email too, once (D-079).
 */
async function markNeedsReconnect(userId: string, reason: string) {
  const [broken] = await adminDb().update(googleCalendarConnections).set({ status: 'needs_reconnect', lastError: reason.slice(0, 300), updatedAt: sql`now()` })
    .where(and(eq(googleCalendarConnections.userId, userId), eq(googleCalendarConnections.status, 'active'))).returning({ userId: googleCalendarConnections.userId })
  if (!broken) return
  const [person] = await adminDb().select({ name: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.id, userId)).limit(1)
  if (person?.email) await sendEmail(person.email, reconnectCalendarEmail({ name: person.name, url: `${siteUrl}${INTEGRATIONS_PATH}` }))
}

// Access tokens last an hour; keep them in memory for the life of this server instance.
const accessTokens = new Map<string, { token: string; expiresAt: number }>()

async function accessTokenFor(userId: string): Promise<string> {
  const cached = accessTokens.get(userId)
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  const [row] = await adminDb().select().from(googleCalendarTokens).where(eq(googleCalendarTokens.userId, userId)).limit(1)
  if (!row) throw new GoogleReconnectNeeded('No stored token')
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decryptSecret(row.refreshTokenCiphertext, encryptionKey) })
    accessTokens.set(userId, { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 })
    return t.access_token
  } catch (error) {
    if (error instanceof GoogleReconnectNeeded) await markNeedsReconnect(userId, 'Google access was revoked or expired. Reconnect to keep syncing.')
    throw error
  }
}

/** Calls a Google Calendar API endpoint as the coach. */
export async function calendarApi<T>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
  const call = async () => fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    // Someone may be waiting for their booking. Changes that time out are tried again later (D-092).
    signal: AbortSignal.timeout(10_000),
    ...init,
    headers: { authorization: `Bearer ${await accessTokenFor(userId)}`, 'content-type': 'application/json', ...init.headers },
    cache: 'no-store',
  })
  let res = await call()
  if (res.status === 401) {
    // The access token may just have gone stale. A 401 means nothing was done, so it's safe to ask again.
    accessTokens.delete(userId)
    res = await call()
  }
  if (res.status === 401) {
    accessTokens.delete(userId)
    await markNeedsReconnect(userId, 'Google rejected our access. Reconnect to keep syncing.')
    throw new GoogleReconnectNeeded('401 from Google Calendar')
  }
  if (!res.ok) throw new GoogleCalendarError(`Google Calendar ${init.method ?? 'GET'} ${path.split('?')[0]} failed: ${res.status}`, res.status)
  return (res.status === 204 ? undefined : await res.json()) as T
}
