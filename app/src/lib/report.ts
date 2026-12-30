import 'server-only'
import { after } from 'next/server'
import { alertEmail, failure, isNoise, sameProblem, type Failure } from './alerts'
import { connectionProblem } from './connection'
import { deliverEmail } from './email/server'
import { LIMITS, uses } from './rate-limit'
import { CONTACT_EMAIL } from './site'

// Tells us by email when something fails (D-143). One email for each problem every six hours, and at most twenty a day:
// they come out of the same allowance as guests' confirmations.

const HOURS = LIMITS.sameProblem.seconds / 3600

/** Only the live site, or while trying it out. */
const alertsOn = () => process.env.VERCEL_ENV === 'production' || process.env.ALERTS === 'on'

/** Trouble with Google, Zoom or Stripe that we try again by ourselves. It's worth an email once it has gone on. */
export const KEEPS_FAILING = { times: 3 }

/** For anything that failed and was caught: writes it to the log, as ever, and tells us. Never throws, and nobody waits for it. */
export function report(what: string, error?: unknown, { times = 1 }: { times?: number } = {}) {
  console.error(...(error === undefined ? [what] : [what, error]))
  if (!alertsOn() || isNoise(error)) return
  const sending = tell(failure(what, error), times)
  try {
    // Without this the server may stop as soon as the page has been sent.
    after(() => sending)
  } catch {
    // Not answering a request, so nothing is about to stop.
  }
}

/** Lets something finish without anyone waiting for it, and reports it if it fails. */
export function inBackground(what: string, work: Promise<unknown>) {
  const done = work.catch((error) => report(what, error))
  try {
    after(() => done)
  } catch {
    // Not answering a request, so nothing is about to stop.
  }
}

const UNCAUGHT = { render: 'A page failed to load', action: 'Something someone pressed failed', route: 'An address the site or another service calls failed', proxy: 'Every page may be failing: the step before them did' }

/** For what nothing caught. Next.js has logged it already. */
export async function reportUncaught(error: unknown, { routePath, routeType }: { routePath: string; routeType: keyof typeof UNCAUGHT }) {
  if (alertsOn() && !isNoise(error)) await tell(failure(UNCAUGHT[routeType] ?? 'Something failed', error, routePath))
}

/** For a page that crashed in someone's browser. */
export async function reportFromBrowser(message: string, page: string) {
  console.error('A page crashed in a browser', page, message)
  // One dropped connection is nobody's fault. When it keeps happening, it may be ours (D-185).
  if (alertsOn() && !isNoise({ message })) await tell(failure('A page crashed in someone’s browser', message, page), connectionProblem(message) ? KEEPS_FAILING.times : 1)
}

/** Problems this server has told us about without the database's help. */
const uncounted = new Set<string>()

async function tell(f: Failure, times = 1) {
  try {
    const problem = sameProblem(f)
    let last = false
    try {
      if ((await inTime(uses('sameProblem', problem))) !== times) return
      const today = await inTime(uses('alertsPerDay', 'all'))
      if (today > LIMITS.alertsPerDay.max) return
      last = today === LIMITS.alertsPerDay.max
    } catch {
      // The database may be what's failing, and it does the counting. Then it's up to three from each server, and Resend drops
      // what two of them say at once.
      if (times > 1 || uncounted.has(problem) || uncounted.size >= 3) return
      uncounted.add(problem)
    }
    await deliverEmail(process.env.ALERT_EMAIL || CONTACT_EMAIL, alertEmail(f, { times, hours: HOURS, last, now: new Date() }),
      { idempotencyKey: `alert:${problem}:${Math.floor(Date.now() / (LIMITS.sameProblem.seconds * 1000))}` })
  } catch (error) {
    console.error('Sending an alert failed', error)
  }
}

const inTime = <T,>(work: Promise<T>) => Promise.race([work, new Promise<never>((_, no) => setTimeout(() => no(new Error('Took too long')), 5000).unref?.())])
