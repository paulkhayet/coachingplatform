import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { rateLimits, unsentEmails } from '@/db/schema'

// Whether the site is working, for a service outside it to ask (D-143). It covers what the site can't tell us itself:
// that it's down, that the 15-minute job has stopped, or that emails aren't going out.

const KEY = 'ran:schedule'

/** The job was here. Good for three runs, so one that's late or missed isn't an alarm. */
export async function scheduleRan(db: AdminDb = adminDb()) {
  const until = sql`now() + interval '50 minutes'`
  await db.insert(rateLimits).values({ key: KEY, hits: 1, resetsAt: until }).onConflictDoUpdate({ target: rateLimits.key, set: { resetsAt: until } })
}

export type Trouble = 'database' | 'schedule' | 'email'

export async function troubles(db: AdminDb = adminDb()): Promise<Trouble[]> {
  try {
    const [row] = await Promise.race([
      db.select({
        ran: sql<boolean>`exists (select 1 from ${rateLimits} where ${rateLimits.key} = ${KEY} and ${rateLimits.resetsAt} > now())`,
        stuck: sql<boolean>`exists (select 1 from ${unsentEmails} where ${unsentEmails.createdAt} < now() - interval '2 hours')`,
      }).from(sql`(select 1) as one`),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('Took too long')), 5000).unref?.()),
    ])
    return [...(row.ran ? [] : ['schedule' as const]), ...(row.stuck ? ['email' as const] : [])]
  } catch (error) {
    console.error('Checking the site’s health failed', error)
    return ['database']
  }
}
