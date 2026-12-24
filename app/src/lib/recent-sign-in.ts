export const RESET_PASSWORD_PATH = '/reset-password'

const RECENT_MS = 60 * 60 * 1000

/**
 * Whether someone signed in within the last hour, by any method (D-084). A new password and deleting the
 * account need it, so neither can be done from a browser that was left signed in. `amr` is from the verified
 * session token: how and when they signed in, in Unix seconds. Refreshing the session doesn't change it.
 */
export function signedInRecently(amr: (string | { timestamp: number })[] | undefined, now = Date.now()) {
  return (amr ?? []).some((entry) => typeof entry === 'object' && now - entry.timestamp * 1000 < RECENT_MS)
}
