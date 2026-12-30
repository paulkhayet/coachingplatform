import 'server-only'
import { createHmac } from 'node:crypto'
import { isIPv6 } from 'node:net'
import { lte, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { rateLimits } from '@/db/schema'
import { deriveKey } from '@/lib/booking/policy'

// Limits on what people can do without an account (D-079). Counted in the database, because each server
// instance has its own memory. Generous enough for an office or school sharing one internet address.

const HOUR = 3600
const DAY = 24 * HOUR

export const LIMITS = {
  /** Booking attempts from one internet address. */
  bookingsPerAddress: { max: 20, seconds: HOUR },
  /** Booking attempts with one email address, across every page: stops anyone filling someone's inbox. */
  bookingsPerEmail: { max: 10, seconds: DAY },
  /** Booking attempts on one page. */
  bookingsPerPage: { max: 60, seconds: HOUR },
  /** Times a guest can move one booking. Each one emails both people. */
  movesPerBooking: { max: 5, seconds: DAY },
  hostMovesPerBooking: { max: 10, seconds: DAY },
  /** Guests one person books in themselves (D-106). Each of them gets emails. */
  addedPerPerson: { max: 100, seconds: DAY },
  /** Booking attempts with one client link (D-137), and how many of those links one person makes or sends again. */
  bookingsPerClientLink: { max: 40, seconds: DAY },
  clientLinksPerPerson: { max: 50, seconds: DAY },
  /** One-off meetings one person makes (D-167). Nothing is sent, so there's room for a busy day. */
  oneOffsPerPerson: { max: 200, seconds: DAY },
  /** Polls one person makes (D-170), and answers from one internet address and to one poll. Each new answer emails the host. */
  pollsPerPerson: { max: 50, seconds: DAY },
  votesPerAddress: { max: 30, seconds: HOUR },
  votesPerPoll: { max: 150, seconds: DAY },
  /** Discount codes tried from one internet address (D-171), so nobody can guess their way to one. */
  codesPerAddress: { max: 30, seconds: HOUR },
  /** Packages and payments started (D-172), from one internet address and with one email address. */
  purchasesPerAddress: { max: 20, seconds: HOUR },
  purchasesPerEmail: { max: 10, seconds: DAY },
  /** Invoices one person sends, or sends again (D-174). */
  invoicesPerPerson: { max: 40, seconds: DAY },
  /** Webhooks one person adds, turns on or tries out (D-175). Each try sends something to an address they typed. */
  webhooksPerPerson: { max: 60, seconds: HOUR },
  /** What Zapier asks with one key (D-176): a few requests each time someone sets up a Zap or turns one on or off. */
  requestsPerKey: { max: 300, seconds: 5 * 60 },
  /** Keys one person makes (D-176). */
  keysPerPerson: { max: 20, seconds: HOUR },
  /** People that guests on one internet address add to their bookings (D-101). Each of them gets emails they didn't ask for. */
  othersPerAddress: { max: 20, seconds: DAY },
  /** The same for one page, however many addresses it comes from. */
  othersPerPage: { max: 60, seconds: DAY },
  /** Reminders a host sends themselves to see what guests get (D-141). */
  testEmailsPerPerson: { max: 20, seconds: DAY },
  /** Visits to booking pages counted from one internet address (D-146), so nobody can make up many. */
  visitsPerAddress: { max: 300, seconds: HOUR },
  /** Answers to routing forms (D-165), from one internet address and to one form. */
  answersPerAddress: { max: 30, seconds: HOUR },
  answersPerForm: { max: 300, seconds: HOUR },
  /** Links looked up on the home page (D-183), from one internet address. Trying a few names takes several each. */
  linksPerAddress: { max: 120, seconds: HOUR },
  contactPerAddress: { max: 5, seconds: HOUR },
  /** Emails to us when something fails (D-143): one for each problem in this time, and so many a day in all. */
  sameProblem: { max: 1, seconds: 6 * HOUR },
  alertsPerDay: { max: 20, seconds: DAY },
  /** Crashes that browsers tell us about, which could be made up. */
  crashesPerAddress: { max: 3, seconds: HOUR },
  crashesPerDay: { max: 5, seconds: DAY },
} as const

export type Limit = keyof typeof LIMITS

/** Counts one use, or several, and says whether it's still allowed. The count and the check are one step, so uses at the same moment can't slip past. */
export const allow = async (limit: Limit, who: string, db: AdminDb = adminDb(), more = 1): Promise<boolean> => (await uses(limit, who, db, more)) <= LIMITS[limit].max

/** Counts one use, or several, and says how many there have been in this limit's time. */
export async function uses(limit: Limit, who: string, db: AdminDb = adminDb(), more = 1): Promise<number> {
  const { seconds } = LIMITS[limit]
  const over = sql`${rateLimits.resetsAt} <= now()`
  const next = sql`now() + ${seconds} * interval '1 second'`
  const [row] = await db
    .insert(rateLimits)
    .values({ key: `${limit}:${scramble(who)}`, hits: more, resetsAt: next })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: { hits: sql`case when ${over} then ${more}::int else ${rateLimits.hits} + ${more}::int end`, resetsAt: sql`case when ${over} then ${next} else ${rateLimits.resetsAt} end` },
    })
    .returning({ hits: rateLimits.hits })
  return row.hits
}

/** Deletes counts that have run out. Called on the reminder schedule. */
export async function clearOldLimits(db: AdminDb = adminDb()) {
  // A value rather than now(), so it's safe on the shared pooler (see poolOptions).
  await db.delete(rateLimits).where(lte(rateLimits.resetsAt, new Date()))
}

/** So the table never holds a readable internet or email address. */
function scramble(who: string) {
  const key = deriveKey(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? '', 'rate limits')
  return createHmac('sha256', key).update(who).digest('base64url').slice(0, 32)
}

/**
 * The visitor's internet address, as Vercel reports it (it overwrites whatever the visitor sends). Null
 * when there isn't one, so people we can't tell apart don't share a limit.
 */
export function visitorAddress(headers: Pick<Headers, 'get'>): string | null {
  const raw = headers.get('x-vercel-forwarded-for') ?? headers.get('x-real-ip') ?? headers.get('x-forwarded-for')
  const ip = raw?.split(',')[0].trim().toLowerCase()
  return ip ? networkOf(ip) : null
}

/** One home or phone gets a whole block of IPv6 addresses (a /64), so that's what counts as one visitor. */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip)
  if (mapped) return mapped[1]
  if (!isIPv6(ip)) return ip
  const [head, tail] = ip.split('%')[0].split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}
