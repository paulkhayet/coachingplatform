import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { adminDb } from '@/db/server'
import { handOver } from '@/lib/team/ownership'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// What each role can and can't do, as the database's own access rules see it (D-154).
describe.skipIf(!DB_URL)('roles (D-154)', () => {
  let sql: postgres.Sql
  let biz: string
  const people: Record<string, { user: string; id: string }> = {}
  const group: Record<string, string> = {}
  const page: Record<string, string> = {}
  type Tx = postgres.TransactionSql
  const by = <T>(who: string, fn: (tx: Tx) => Promise<T>) => as(sql, people[who].user, fn)
  const denied = { code: '42501' }

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.businesses`
    await sql`DELETE FROM auth.users`
    const owner = await createUser(sql, 'olga@example.com', 'Olga')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    people.olga = { user: owner, id: (await sql`UPDATE public.memberships SET coaches = true WHERE business_id = ${biz} RETURNING id`)[0].id }
    // Lea runs Sales. Sal is in it. Sue is only in Support.
    for (const [name, role] of [['adam', 'admin'], ['lea', 'coach'], ['sal', 'coach'], ['sue', 'coach']]) {
      const user = await createUser(sql, `${name}@example.com`, name)
      people[name] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, ${role}, true) RETURNING id`)[0].id }
    }
    for (const name of ['sales', 'support']) group[name] = (await sql`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${biz}, ${name}, ${name}) RETURNING id`)[0].id
    for (const [g, who, lead] of [['sales', 'lea', true], ['sales', 'sal', false], ['support', 'sue', false]] as const) await sql`INSERT INTO public.team_group_members (group_id, membership_id, business_id, lead) VALUES (${group[g]}, ${people[who].id}, ${biz}, ${lead})`
    const type = async (slug: string, host: string | null, groupId: string | null) => (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id, group_id) VALUES (${biz}, ${slug}, ${slug}, 30, 'phone', ${host}, ${groupId}) RETURNING id`)[0].id as string
    page.demo = await type('demo', people.sal.id, group.sales)
    page.shared = await type('shared', null, group.sales)
    page.help = await type('help', people.sue.id, group.support)
    page.plain = await type('plain', people.sal.id, null)
    await sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${page.shared}, ${people.sal.id}, ${biz}), (${page.shared}, ${people.sue.id}, ${biz})`
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  const edit = (who: string, id: string, change: Record<string, unknown> = { title: 'New' }) => by(who, (tx) => tx`UPDATE public.booking_pages SET ${tx(change as never)} WHERE id = ${id} RETURNING id`)
  const add = (who: string, slug: string, host: string | null, groupId: string | null) => by(who, (tx) => tx`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id, group_id) VALUES (${biz}, ${slug}, ${slug}, 30, 'phone', ${host}, ${groupId}) RETURNING id`)
  const setHosts = (who: string, id: string, hosts: string[]) => by(who, (tx) => tx`SELECT public.set_event_type_hosts(${id}, ${tx.json(hosts.map((h) => ({ membership_id: people[h].id, pool: null, priority: 0, hours: null, location_type: null, location_detail: null })))})`)
  const hostsOf = async (id: string) => (await sql`SELECT membership_id FROM public.booking_page_hosts WHERE booking_page_id = ${id}`).map((r) => Object.keys(people).find((k) => people[k].id === r.membership_id)).sort()

  it('lets a group administrator run their group', async () => {
    expect(await by('lea', (tx) => tx`UPDATE public.team_groups SET name = 'Sales team', slug = 'sales-team', about = 'Hi' WHERE id = ${group.sales} RETURNING id`)).toHaveLength(1)
    await by('lea', (tx) => tx`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${group.sales}, ${people.sue.id}, ${biz})`)
    expect(await by('lea', (tx) => tx`DELETE FROM public.team_group_members WHERE group_id = ${group.sales} AND membership_id = ${people.sue.id} RETURNING membership_id`)).toHaveLength(1)
    expect(await edit('lea', page.demo, { title: 'Demo', active: false, price_cents: 1000 })).toHaveLength(1)
    expect(await edit('lea', page.demo, { host_membership_id: people.lea.id })).toHaveLength(1)
    expect(await add('lea', 'pitch', people.sal.id, group.sales)).toHaveLength(1)
    const [own] = await add('lea', 'team-pitch', null, group.sales)
    await setHosts('lea', own.id, ['lea', 'sal'])
    expect(await hostsOf(own.id)).toEqual(['lea', 'sal'])
  })

  it('lets them do nothing else', async () => {
    // Another group, or its people and event types.
    expect(await by('lea', (tx) => tx`UPDATE public.team_groups SET name = 'Mine' WHERE id = ${group.support} RETURNING id`)).toHaveLength(0)
    await expect(by('lea', (tx) => tx`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${group.support}, ${people.lea.id}, ${biz})`)).rejects.toMatchObject(denied)
    expect(await by('lea', (tx) => tx`DELETE FROM public.team_group_members WHERE group_id = ${group.support} RETURNING membership_id`)).toHaveLength(0)
    expect(await edit('lea', page.help)).toHaveLength(0)
    expect(await edit('lea', page.plain)).toHaveLength(0)
    // Taking an event type out of the group, giving it to someone outside it, or making one there or outside any group.
    await expect(edit('lea', page.demo, { group_id: null })).rejects.toMatchObject(denied)
    await expect(edit('lea', page.demo, { group_id: group.support })).rejects.toMatchObject(denied)
    await expect(edit('lea', page.demo, { host_membership_id: people.sue.id })).rejects.toMatchObject(denied)
    await expect(add('lea', 'a', people.sue.id, group.sales)).rejects.toMatchObject(denied)
    await expect(add('lea', 'b', people.sal.id, null)).rejects.toMatchObject(denied)
    await expect(add('lea', 'c', null, group.support)).rejects.toMatchObject(denied)
    await expect(setHosts('lea', page.help, ['lea'])).rejects.toMatchObject(denied)
    // Deciding who runs a group, or deleting it.
    expect(await by('lea', (tx) => tx`UPDATE public.team_group_members SET lead = true WHERE group_id = ${group.sales} RETURNING membership_id`)).toHaveLength(0)
    await expect(by('lea', (tx) => tx`INSERT INTO public.team_group_members (group_id, membership_id, business_id, lead) VALUES (${group.sales}, ${people.sue.id}, ${biz}, true)`)).rejects.toMatchObject(denied)
    expect(await by('lea', (tx) => tx`DELETE FROM public.team_group_members WHERE group_id = ${group.sales} AND lead RETURNING membership_id`)).toHaveLength(0)
    expect(await by('lea', (tx) => tx`DELETE FROM public.team_groups RETURNING id`)).toHaveLength(0)
    // The business, its people, invitations and payments.
    expect(await by('lea', (tx) => tx`UPDATE public.businesses SET name = 'Mine' RETURNING id`)).toHaveLength(0)
    expect(await by('lea', (tx) => tx`UPDATE public.memberships SET title = 'Boss' RETURNING id`)).toHaveLength(0)
    expect(await by('lea', (tx) => tx`SELECT id FROM public.invitations`)).toHaveLength(0)
    expect(await by('lea', (tx) => tx`SELECT business_id FROM public.stripe_accounts`)).toHaveLength(0)
    await expect(by('lea', (tx) => tx`UPDATE public.bookings SET title = 'x'`)).rejects.toMatchObject(denied)
  })

  it('stops being theirs once they leave the team, or stop running it', async () => {
    await by('adam', (tx) => tx`UPDATE public.team_group_members SET lead = false WHERE membership_id = ${people.lea.id}`)
    expect(await edit('lea', page.demo)).toHaveLength(0)
    await by('olga', (tx) => tx`UPDATE public.team_group_members SET lead = true WHERE membership_id = ${people.lea.id}`)
    expect(await edit('lea', page.demo)).toHaveLength(1)
    await by('olga', (tx) => tx`UPDATE public.memberships SET status = 'inactive' WHERE id = ${people.lea.id}`)
    expect(await edit('lea', page.demo)).toHaveLength(0)
  })

  it('gives members only what’s theirs', async () => {
    expect(await edit('sal', page.demo)).toHaveLength(1)
    expect(await edit('sal', page.help)).toHaveLength(0)
    expect(await edit('sal', page.shared)).toHaveLength(0)
    await expect(edit('sal', page.demo, { host_membership_id: people.sue.id })).rejects.toMatchObject(denied)
    await expect(add('sal', 'x', people.lea.id, group.sales)).rejects.toMatchObject(denied)
    await expect(setHosts('sal', page.shared, ['sal'])).rejects.toMatchObject(denied)
    expect(await hostsOf(page.shared)).toEqual(['sal', 'sue'])
  })

  it('changes hosts all at once, or not at all', async () => {
    // Sue isn't in Sales. She can stay, because Lea isn't the one adding her, and can be taken out, but not put back.
    await setHosts('lea', page.shared, ['sue', 'lea'])
    expect(await hostsOf(page.shared)).toEqual(['lea', 'sue'])
    await setHosts('lea', page.shared, ['lea'])
    await expect(setHosts('lea', page.shared, ['sal', 'sue'])).rejects.toMatchObject(denied)
    expect(await hostsOf(page.shared)).toEqual(['lea'])
    await setHosts('adam', page.shared, ['sue', 'sal', 'adam'])
    expect(await hostsOf(page.shared)).toEqual(['adam', 'sal', 'sue'])
    await setHosts('adam', page.shared, [])
    expect(await hostsOf(page.shared)).toEqual([])
  })

  it('lets only the owner change roles, and never to owner', async () => {
    const change = (who: string, target: string, role: string) => by(who, (tx) => tx`UPDATE public.memberships SET role = ${role} WHERE id = ${people[target].id} RETURNING id`)
    expect(await change('olga', 'sal', 'admin')).toHaveLength(1)
    expect(await change('olga', 'sal', 'coach')).toHaveLength(1)
    for (const who of ['adam', 'lea', 'sal']) expect(await change(who, 'sue', 'admin')).toHaveLength(0)
    expect(await change('adam', 'adam', 'owner')).toHaveLength(0)
    expect(await change('olga', 'olga', 'coach')).toHaveLength(0)
    await expect(change('olga', 'sal', 'owner')).rejects.toMatchObject(denied)
  })

  const owners = async () => (await sql`SELECT id FROM public.memberships WHERE business_id = ${biz} AND role = 'owner' AND status = 'active'`).map((r) => Object.keys(people).find((k) => people[k].id === r.id))

  it('hands a business over, and always leaves exactly one owner', async () => {
    expect(await handOver({ businessId: biz, from: people.olga.id, to: people.sal.id })).toEqual({ email: 'sal@example.com' })
    expect(await owners()).toEqual(['sal'])
    expect(await sql`SELECT role, financial, title FROM public.memberships WHERE id = ${people.olga.id}`).toEqual([{ role: 'admin', financial: false, title: null }])
    // Olga can't take it back, or hand on what isn't hers.
    expect(await handOver({ businessId: biz, from: people.olga.id, to: people.sue.id })).toBeNull()
    expect(await handOver({ businessId: biz, from: people.sal.id, to: people.sal.id })).toBeNull()
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${people.sue.id}`
    expect(await handOver({ businessId: biz, from: people.sal.id, to: people.sue.id })).toBeNull()
    expect(await handOver({ businessId: crypto.randomUUID(), from: people.sal.id, to: people.lea.id })).toBeNull()
    expect(await owners()).toEqual(['sal'])
    // Two at the same moment: one of them wins.
    const both = await Promise.all([handOver({ businessId: biz, from: people.sal.id, to: people.lea.id }), handOver({ businessId: biz, from: people.sal.id, to: people.adam.id })])
    expect(both.filter(Boolean)).toHaveLength(1)
    expect(await owners()).toHaveLength(1)
  })

  it('never leaves a business without an owner, whoever asks', async () => {
    await expect(sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${people.olga.id}`).rejects.toMatchObject({ code: '23514' })
    await expect(sql`UPDATE public.memberships SET role = 'admin' WHERE id = ${people.olga.id}`).rejects.toMatchObject({ code: '23514' })
    expect(await owners()).toEqual(['olga'])
  })

  it('doesn’t hand over a personal account', async () => {
    const mine = await by('olga', async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Olga', 'olga', 'UTC') AS id`)[0].id)
    const [{ id: from }] = await sql`SELECT id FROM public.memberships WHERE business_id = ${mine}`
    expect(await handOver({ businessId: mine, from, to: people.sal.id })).toBeNull()
  })
})
