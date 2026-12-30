import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminDb } from '@/db/server'
import { setupLeft } from '@/lib/team/setup'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

describe.skipIf(!DB_URL)('who still has something to set up (D-153)', () => {
  let sql: postgres.Sql
  let biz: string
  const member: Record<string, { user: string; id: string }> = {}

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const owner = await createUser(sql, 'olga@example.com', 'Olga')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    await sql`UPDATE public.memberships SET coaches = false WHERE business_id = ${biz}`
    for (const name of ['ann', 'ben', 'cat', 'dan']) {
      const user = await createUser(sql, `${name}@example.com`, name)
      member[name] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, 'coach', ${name !== 'dan'}) RETURNING id`)[0].id }
    }
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  const calendar = (name: string, status: string) => sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes, status) VALUES (${member[name].user}, ${`${name}@example.com`}, ${name}, '{}', ${status})
    ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status`

  it('names what’s missing for people who take calls, and drops them once it’s done', async () => {
    const before = await setupLeft(biz, true)
    expect(before.get(member.ann.id)).toEqual(['hours', 'calendar'])
    // Someone who doesn't take calls has nothing to set up.
    expect([before.has(member.dan.id), before.size]).toEqual([false, 3])

    await sql`INSERT INTO public.availability_schedules (user_id, timezone, weekly_hours) VALUES (${member.ann.user}, 'UTC', '[]'), (${member.ben.user}, 'UTC', '[]')`
    await calendar('ann', 'active')
    await calendar('ben', 'needs_reconnect')
    const after = await setupLeft(biz, true)
    expect(Object.fromEntries(after)).toEqual({ [member.ben.id]: ['reconnect'], [member.cat.id]: ['hours', 'calendar'] })
    // Where calendars can't be connected at all, nobody is asked to.
    expect(Object.fromEntries(await setupLeft(biz, false))).toEqual({ [member.cat.id]: ['hours'] })
  })

  it('leaves out people who have left, and other businesses', async () => {
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${member.cat.id}`
    expect([...(await setupLeft(biz, true)).keys()]).toEqual([member.ben.id])
    expect((await setupLeft(crypto.randomUUID(), true)).size).toBe(0)
  })
})
