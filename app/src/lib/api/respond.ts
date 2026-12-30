import 'server-only'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { holderOf, type KeyHolder } from './keys'

const headers = { 'cache-control': 'no-store' }
export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers })
/** Zapier shows `message` to whoever is setting up the Zap, so it's written for them. */
export const refuse = (status: number, message: string) => answer({ message }, status)

/** Runs one of the key's requests: who's asking, how often, and nothing leaking if it goes wrong. */
export async function withKey(request: Request, run: (who: KeyHolder) => Promise<Response>): Promise<Response> {
  try {
    const who = await holderOf(request)
    if (!who) return refuse(401, 'That key doesn’t work. Make a new one in schedulefa.st, under Settings → Integrations → Zapier.')
    if (!(await allow('requestsPerKey', who.keyId))) return refuse(429, 'That’s a lot in a short time. Please try again in a few minutes.')
    return await run(who)
  } catch (error) {
    report('A request with a key failed', error)
    return refuse(500, 'Something went wrong on our side. Please try again.')
  }
}
