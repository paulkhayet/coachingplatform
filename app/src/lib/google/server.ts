import 'server-only'
import { accessTokenFor, forgetAccessToken, hasActive, lookupAccounts, markNeedsReconnect, ReconnectNeeded } from '@/lib/calendars/accounts'
import { siteUrl } from '@/lib/env'
import { openTo } from '@/lib/open-to'

// Server-side Google Calendar access: plain HTTPS calls to Google's REST APIs. What's connected is kept in lib/calendars.

const clientId = process.env.GOOGLE_CLIENT_ID ?? ''
const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? ''
const encryptionKey = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? ''

export const isGoogleCalendarConfigured = Boolean(clientId && clientSecret && encryptionKey)
export const googleClientId = clientId
export const googleRedirectUri = `${siteUrl}/api/google/callback`

export function calendarAllowed(email: string) {
  return openTo(email, { open: process.env.GOOGLE_CALENDAR_OPEN, testers: process.env.GOOGLE_CALENDAR_TESTERS })
}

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
    if (json.error === 'invalid_grant') throw new ReconnectNeeded(json.error_description ?? 'invalid_grant')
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

// ── Connected accounts ───────────────────────────────────────────────────────────────────────────────

/** Whether someone can offer Google Meet, and whether their bookings would get a link right now (D-078). */
export async function meetForHost(user: { id: string; email: string }) {
  const available = isGoogleCalendarConfigured && calendarAllowed(user.email)
  return { available, connected: available && hasActive((await lookupAccounts(user.id)).accounts, 'google') }
}

const accessToken = (accountId: string) => accessTokenFor(accountId, async (refreshToken) => {
  const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })
  return { token: t.access_token, expiresIn: t.expires_in }
}, 'Google access was revoked or expired. Reconnect to keep syncing.')

/** Calls a Google Calendar API endpoint on one of someone's connected accounts. */
export async function calendarApi<T>(accountId: string, path: string, init: RequestInit = {}): Promise<T> {
  const call = async () => fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    // Someone may be waiting for their booking. Changes that time out are tried again later (D-092).
    signal: AbortSignal.timeout(10_000),
    ...init,
    headers: { authorization: `Bearer ${await accessToken(accountId)}`, 'content-type': 'application/json', ...init.headers },
    cache: 'no-store',
  })
  let res = await call()
  if (res.status === 401) {
    // The access token may just have gone stale. A 401 means nothing was done, so it's safe to ask again.
    forgetAccessToken(accountId)
    res = await call()
  }
  if (res.status === 401) {
    forgetAccessToken(accountId)
    await markNeedsReconnect(accountId, 'Google rejected our access. Reconnect to keep syncing.')
    throw new ReconnectNeeded('401 from Google Calendar')
  }
  if (!res.ok) throw new GoogleCalendarError(`Google Calendar ${init.method ?? 'GET'} ${path.split('?')[0]} failed: ${res.status}`, res.status)
  return (res.status === 204 ? undefined : await res.json()) as T
}
