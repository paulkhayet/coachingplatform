import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Event types members set up with their colleagues, unless the owner turns that off (D-155).
describe.skipIf(!DB_URL)('members share event types (D-155)', () => {
  let sql: postgres.Sql
  let biz: string
  const people: Record<string, { user: string; id: string }> = {}
  type Tx = postgres.TransactionSql
  const by = <T>(who: string, fn: (tx: Tx) => Promise<T>) => as(sql, people[who].user, fn)
  const denied = { code: '42501' }

  beforeAll(async () => {
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.businesses`
    await sql`DELETE FROM auth.users`
    const owner = await createUser(sql, 'olga@example.com', 'Olga')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    people.olga = { user: owner, id: (await sql`SELECT id FROM public.memberships WHERE business_id = ${biz}`)[0].id }
    for (const [name, role] of [['adam', 'admin'], ['mia', 'coach'], ['ned', 'coach']]) {
      const user = await createUser(sql, `${name}@example.com`, name)
      people[name] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, ${role}, true) RETURNING id`)[0].id }
    }
  })
  afterAll(async () => { await sql?.end() })

  const add = async (who: string, slug: string, host: string | null) => (await by(who, (tx) => tx`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, ${slug}, ${slug}, 30, 'phone', ${host && people[host].id}) RETURNING id`))[0].id as string
  const edit = (who: string, id: string, change: Record<string, unknown> = { title: 'New' }) => by(who, (tx) => tx`UPDATE public.booking_pages SET ${tx(change as never)} WHERE id = ${id} RETURNING id`)
  const setHosts = (who: string, id: string, hosts: string[]) => by(who, (tx) => tx`SELECT public.set_event_type_hosts(${id}, ${tx.json(hosts.map((h) => ({ membership_id: people[h].id, pool: null, priority: 0, hours: null, location_type: null, location_detail: null })))})`)
  const editors = async (id: string) => (await sql`SELECT membership_id FROM public.booking_page_access WHERE booking_page_id = ${id} AND can_edit`).map((r) => Object.keys(people).find((k) => people[k].id === r.membership_id))
  const allow = (on: boolean) => by('olga', (tx) => tx`UPDATE public.businesses SET members_share = ${on} WHERE id = ${biz} RETURNING id`)

  it('lets a member set one up with colleagues, and go on changing it', async () => {
    const id = await add('mia', 'together', null)
    await setHosts('mia', id, ['mia', 'ned'])
    expect(await editors(id)).toEqual(['mia'])
    expect(await edit('mia', id, { title: 'Together', active: true })).toHaveLength(1)
    await setHosts('mia', id, ['ned', 'adam'])
    // Hosting it doesn't let Ned change it, and nobody else on the team can either.
    expect(await edit('ned', id)).toHaveLength(0)
    await expect(setHosts('ned', id, ['ned'])).rejects.toMatchObject(denied)
    expect(await edit('adam', id)).toHaveLength(1)
  })

  it('lets them share one of their own, and take it back', async () => {
    const id = await add('mia', 'mine', 'mia')
    expect(await editors(id)).toEqual([])
    expect(await edit('mia', id, { host_membership_id: null })).toHaveLength(1)
    await setHosts('mia', id, ['mia', 'ned'])
    expect(await editors(id)).toEqual(['mia'])
    await setHosts('mia', id, [])
    expect(await edit('mia', id, { host_membership_id: people.mia.id })).toHaveLength(1)
  })

  it('doesn’t let them make one that only a colleague hosts, or share someone else’s', async () => {
    await expect(add('mia', 'theirs', 'ned')).rejects.toMatchObject(denied)
    const neds = await add('ned', 'neds', 'ned')
    expect(await edit('mia', neds, { host_membership_id: null })).toHaveLength(0)
    const adams = await add('adam', 'team', null)
    expect(await editors(adams)).toEqual([])
    expect(await edit('mia', adams)).toHaveLength(0)
  })

  it('stops when the owner turns it off, without changing the ones there are', async () => {
    const before = await add('mia', 'before', null)
    const own = await add('mia', 'own', 'mia')
    for (const who of ['adam', 'mia']) expect(await by(who, (tx) => tx`UPDATE public.businesses SET members_share = false WHERE id = ${biz} RETURNING id`)).toHaveLength(0)
    expect(await allow(false)).toHaveLength(1)
    await expect(add('mia', 'after', null)).rejects.toMatchObject(denied)
    await expect(edit('mia', own, { host_membership_id: null })).rejects.toMatchObject(denied)
    expect(await edit('mia', own)).toHaveLength(1)
    expect(await edit('mia', before)).toHaveLength(1)
    await setHosts('mia', before, ['mia', 'ned'])
    expect(await add('adam', 'managers-still-can', null)).toBeTruthy()
  })

  it('ends when they leave the team', async () => {
    const id = await add('mia', 'together', null)
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${people.mia.id}`
    expect(await editors(id)).toEqual([])
    await expect(add('mia', 'again', null)).rejects.toMatchObject(denied)
    await sql`UPDATE public.memberships SET status = 'active' WHERE id = ${people.mia.id}`
    expect(await edit('mia', id)).toHaveLength(0)
  })

  it('doesn’t let anyone give themselves access', async () => {
    const id = await add('adam', 'team', null)
    await expect(by('mia', (tx) => tx`INSERT INTO public.booking_page_access (booking_page_id, membership_id, business_id, can_edit) VALUES (${id}, ${people.mia.id}, ${biz}, true)`)).rejects.toMatchObject(denied)
    const outsider = await createUser(sql, 'out@example.com', 'Out')
    expect(await as(sql, outsider, (tx) => tx`SELECT 1 FROM public.booking_page_access`)).toHaveLength(0)
    await expect(as(sql, outsider, (tx) => tx`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type) VALUES (${biz}, 'x-y', 'X', 30, 'phone')`)).rejects.toMatchObject(denied)
  })
})
