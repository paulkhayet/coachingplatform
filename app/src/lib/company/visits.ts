import 'server-only'
import { headers } from 'next/headers'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { cleanSource } from '@/lib/booking/visit-source'
import { visitorFrom } from '@/lib/booking/visits'
import { allow } from '@/lib/rate-limit'
import { inBackground } from '@/lib/report'

// Counting visits to our own home and sign-up pages (D-147), the way visits to booking pages are: once a day for each
// person, without cookies, and forgetting who they were after a day (see clearVisitKeys).

const ABOUT = 'schedulefa.st'
const moment = (now: Date) => sql`${now.toISOString()}::timestamptz`

/** Counts someone who isn't signed in. Says whether it counted. */
export async function countSiteVisit({ source, signUp = false }: { source?: unknown; signUp?: boolean }, sent: Pick<Headers, 'get'>, now = new Date()): Promise<boolean> {
  const who = visitorFrom(sent, now)
  if (!who || !(await allow('visitsPerAddress', who.address))) return false
  await adminDb().execute(sql`
    insert into public.site_visits (visitor_key, source, opened_sign_up, created_at) values (${who.key(ABOUT)}, ${cleanSource(source)}::text, ${signUp}, ${moment(now)})
    on conflict (visitor_key) do update set
      opened_sign_up = site_visits.opened_sign_up or excluded.opened_sign_up,
      source = coalesce(site_visits.source, excluded.source)`)
  return true
}

/** Remembers which of today's visits a new account came from, so we know what brings people in. Once for each account. */
export async function linkSignUp(userId: string, sent: Pick<Headers, 'get'>, now = new Date()) {
  const who = visitorFrom(sent, now)
  if (!who) return
  // Supabase makes up an id when the address already has an account, and people add businesses long after they join.
  await adminDb().execute(sql`
    update public.site_visits v set user_id = p.id, opened_sign_up = true from public.profiles p
    where p.id = ${userId}::uuid and p.created_at > ${moment(now)} - interval '1 day' and v.visitor_key = ${who.key(ABOUT)} and v.user_id is null
      and not exists (select 1 from public.site_visits o where o.user_id = p.id)`)
}

/** The same from a form. Nobody waits for it, and it can't stop anyone signing up. */
export async function noteSignUp(userId: string) {
  const sent = await headers()
  inBackground('Linking a sign-up to its visit failed', linkSignUp(userId, sent))
}
