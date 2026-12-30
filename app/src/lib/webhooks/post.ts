import 'server-only'
import { lookup as resolve } from 'node:dns'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import type { LookupFunction } from 'node:net'
import { isIP } from 'node:net'
import { isPublicIp, localAllowed, readAddress } from './address'

/** How long an address has to answer. */
const TIMEOUT_MS = 10_000

/** Our own words, safe to show. Nothing an address sends back is ever shown, or somebody could read what they shouldn't. */
class NotAllowed extends Error {}

/**
 * Looks a name up and refuses it if any answer isn't public. The connection is made to what this gives back, so a name
 * can't pass the check and then lead somewhere else.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, { all: true, family: options.family }, (error, found) => {
    if (error) return callback(error, '')
    if (!found.length || found.some((a) => !isPublicIp(a.address))) return callback(new NotAllowed('It leads to a private address, so we didn’t send anything'), '')
    if (options.all) return callback(null, found)
    callback(null, found[0].address, found[0].family)
  })
}

export type Answer = { ok: true; code: number } | { ok: false; code?: number; error: string }

/** Sends one message, following no redirects and reading nothing but the answer's number. */
export function post(address: string, headers: Record<string, string>, body: string): Promise<Answer> {
  const checked = readAddress(address)
  if ('problem' in checked) return Promise.resolve({ ok: false, error: checked.problem })
  const url = new URL(checked.url)
  const local = localAllowed() && ['localhost', '127.0.0.1'].includes(url.hostname)
  // A lookup isn't done for an address that's a number already.
  const ip = url.hostname.replace(/^\[|\]$/g, '')
  if (!local && isIP(ip) && !isPublicIp(ip)) return Promise.resolve({ ok: false, error: 'It leads to a private address, so we didn’t send anything' })
  return new Promise((done) => {
    const send = url.protocol === 'http:' ? http : https
    const req = send(url, {
      method: 'POST', agent: false, signal: AbortSignal.timeout(TIMEOUT_MS), ...(local ? {} : { lookup: publicLookup }),
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'user-agent': 'schedulefa.st-webhooks/1', ...headers },
    }, (res) => {
      const code = res.statusCode ?? 0
      res.destroy()
      done(code >= 200 && code < 300 ? { ok: true, code } : { ok: false, code, error: code >= 300 && code < 400 ? `It sent us on to another address (${code}), which we don’t follow` : `It answered ${code}` })
    })
    req.on('error', (error: NodeJS.ErrnoException) => done({ ok: false, error: why(error) }))
    req.end(body)
  })
}

function why(error: NodeJS.ErrnoException) {
  if (error instanceof NotAllowed) return error.message
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return `It didn’t answer within ${TIMEOUT_MS / 1000} seconds`
  if (error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN') return 'We couldn’t find that address'
  if (error.code === 'ECONNREFUSED') return 'Nothing answered at that address'
  if (/CERT|SSL|TLS|SELF_SIGNED/.test(error.code ?? '')) return 'Its security certificate isn’t valid'
  return 'We couldn’t connect to it'
}
