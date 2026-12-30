import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import { analyticsFor } from '@/lib/booking/analytics'
import { periodFor } from '@/lib/booking/analytics-view'
import { listPublicPages, movedLink } from '@/lib/booking/server'
import { countVisit, visitedPage } from '@/lib/booking/visits'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: vi.fn(async () => true), deliverEmail: vi.fn(async () => 'sent') }))

describe.skipIf(!DB_URL)('groups (D-152)', () => {
  let sql: postgres.Sql
  let biz: string
  let elsewhere: string
  const people: Record<string, { user: string; id: string }> = {}
  const page: Record<string, string> = {}
  let sales: string
  let support: string

  const type = async (slug: string, host: string | null, over: Record<string, unknown> = {}) =>
    (await sql`INSERT INTO public.booking_pages ${sql({ business_id: biz, slug, title: slug, duration_minutes: 30, location_type: 'phone', host_membership_id: host, ...over } as never)} RETURNING id`)[0].id as string
  const group = async (name: string, businessId = biz) => (await sql`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${businessId}, ${name}, ${name.toLowerCase()}) RETURNING id`)[0].id as string

  beforeAll(async () => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const owner = await createUser(sql, 'olga@example.com', 'Olga Reyes')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    const [{ id: ownerMember }] = await sql`UPDATE public.memberships SET coaches = true WHERE business_id = ${biz} RETURNING id`
    people.olga = { user: owner, id: ownerMember }
    for (const [name, role] of [['adam', 'admin'], ['ann', 'coach'], ['ben', 'coach']]) {
      const user = await createUser(sql, `${name}@example.com`, name)
      people[name] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, ${role}, true) RETURNING id`)[0].id }
    }
    const stranger = await createUser(sql, 'stan@example.com', 'Stan')
    people.stan = { user: stranger, id: '' }
    elsewhere = await as(sql, stranger, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Elsewhere', 'elsewhere', 'UTC') AS id`)[0].id)
    sales = await group('Sales')
    support = await group('Support')
    await sql`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${sales}, ${people.ann.id}, ${biz})`
    page.demo = await type('demo', people.ann.id, { group_id: sales })
    page.intro = await type('intro', people.ben.id)
    page.hidden = await type('hidden', people.ann.id, { group_id: sales, unlisted: true })
    page.off = await type('off', people.ann.id, { group_id: sales, active: false })
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('has a page that lists only what’s in it', async () => {
    const all = (await listPublicPages('trio'))!
    expect(all.pages.map((p) => p.slug)).toEqual(['demo', 'intro'])
    // Support has nothing to book, so it isn't a heading.
    expect(all.groups.map((g) => g.name)).toEqual(['Sales'])
    const one = (await listPublicPages('trio', 'sales'))!
    expect([one.group?.name, one.pages.map((p) => p.slug)]).toEqual(['Sales', ['demo']])
    expect((await listPublicPages('trio', 'support'))!.pages).toEqual([])
    expect(await listPublicPages('trio', 'nothing')).toBeNull()
    expect(await listPublicPages('elsewhere', 'sales')).toBeNull()
  })

  it('never shares a link with an event type, however it’s asked for', async () => {
    await expect(type('sales', people.ann.id)).rejects.toMatchObject({ code: '23505', constraint_name: 'booking_pages_business_slug_key' })
    await expect(sql`UPDATE public.booking_pages SET slug = 'sales' WHERE id = ${page.intro}`).rejects.toMatchObject({ code: '23505' })
    await expect(group('Intro')).rejects.toMatchObject({ code: '23505', constraint_name: 'team_groups_business_slug_key' })
    await expect(sql`UPDATE public.team_groups SET slug = 'demo' WHERE id = ${support}`).rejects.toMatchObject({ code: '23505' })
    // Another business can use the same words.
    expect(await group('Demo', elsewhere)).toBeTruthy()

    // Two people taking the same link at the same moment: one gets it.
    const both = [postgres(DB_URL!, { max: 1 }), postgres(DB_URL!, { max: 1 })]
    const taken = await Promise.allSettled([
      both[0].begin(async (tx) => { await tx`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${biz}, 'Race', 'race')`; await tx`SELECT pg_sleep(0.2)` }),
      both[1].begin(async (tx) => { await tx`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, 'race', 'Race', 30, 'phone', ${people.ann.id})`; await tx`SELECT pg_sleep(0.2)` }),
    ])
    await Promise.all(both.map((c) => c.end()))
    expect(taken.map((t) => t.status).sort()).toEqual(['fulfilled', 'rejected'])
    await sql`DELETE FROM public.team_groups WHERE slug = 'race'`
    await sql`DELETE FROM public.booking_pages WHERE slug = 'race'`
  })

  it('keeps old links going to it, until something else takes them', async () => {
    await sql`UPDATE public.team_groups SET slug = 'helpdesk' WHERE id = ${support}`
    expect(await movedLink('trio', 'support')).toEqual({ business: 'trio', page: 'helpdesk' })
    expect(await movedLink('trio', 'helpdesk')).toBeNull()
    const taken = await type('support', people.ben.id)
    expect(await movedLink('trio', 'support')).toBeNull()
    await sql`DELETE FROM public.booking_pages WHERE id = ${taken}`
    // And the other way round: a group can have a link an event type used to have.
    await sql`UPDATE public.booking_pages SET slug = 'hello' WHERE id = ${page.intro}`
    expect(await movedLink('trio', 'intro')).toEqual({ business: 'trio', page: 'hello' })
    await sql`UPDATE public.team_groups SET slug = 'intro' WHERE id = ${support}`
    expect(await movedLink('trio', 'intro')).toBeNull()
    await sql`UPDATE public.team_groups SET slug = 'support' WHERE id = ${support}`
    await sql`UPDATE public.booking_pages SET slug = 'intro' WHERE id = ${page.intro}`
  })

  it('can be seen by the team, and changed only by owners and administrators', async () => {
    for (const who of ['olga', 'adam', 'ann', 'ben']) expect(await as(sql, people[who].user, (tx) => tx`SELECT id FROM public.team_groups WHERE business_id = ${biz}`)).toHaveLength(2)
    expect(await as(sql, people.stan.user, (tx) => tx`SELECT id FROM public.team_groups WHERE business_id = ${biz}`)).toHaveLength(0)
    expect(await as(sql, people.stan.user, (tx) => tx`SELECT group_id FROM public.team_group_members`)).toHaveLength(0)

    const rename = (who: string) => as(sql, people[who].user, (tx) => tx`UPDATE public.team_groups SET about = 'Hi' WHERE id = ${sales} RETURNING id`)
    expect(await rename('ann')).toHaveLength(0)
    expect(await rename('stan')).toHaveLength(0)
    expect(await rename('adam')).toHaveLength(1)
    const join = (who: string, member: string) => as(sql, people[who].user, (tx) => tx`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${support}, ${people[member].id}, ${biz})`)
    await expect(join('ben', 'ben')).rejects.toMatchObject({ code: '42501' })
    await expect(join('stan', 'ben')).rejects.toMatchObject({ code: '42501' })
    await join('olga', 'ben')
    expect(await as(sql, people.ann.user, (tx) => tx`DELETE FROM public.team_group_members WHERE group_id = ${support} RETURNING membership_id`)).toHaveLength(0)
    expect(await as(sql, people.ann.user, (tx) => tx`DELETE FROM public.team_groups RETURNING id`)).toHaveLength(0)
    // Nobody makes one past the plan check, or moves one to another business.
    await expect(as(sql, people.olga.user, (tx) => tx`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${biz}, 'Extra', 'extra')`)).rejects.toMatchObject({ code: '42501' })
    await expect(as(sql, people.olga.user, (tx) => tx`UPDATE public.team_groups SET business_id = ${elsewhere} WHERE id = ${sales}`)).rejects.toMatchObject({ code: '42501' })
    await expect(as(sql, people.olga.user, (tx) => tx`SELECT * FROM public.old_group_links`)).rejects.toMatchObject({ code: '42501' })
  })

  it('takes event types from people in it, and from whoever runs the business', async () => {
    const put = (who: string, id: string, groupId: string | null) => as(sql, people[who].user, (tx) => tx`UPDATE public.booking_pages SET group_id = ${groupId} WHERE id = ${id} RETURNING id`)
    await expect(put('ben', page.intro, sales)).rejects.toMatchObject({ code: '42501' })
    expect(await put('ben', page.intro, support)).toHaveLength(1)
    expect(await put('ben', page.intro, null)).toHaveLength(1)
    expect(await put('adam', page.intro, sales)).toHaveLength(1)
    // Someone who isn't in the group can still edit their event type without losing its place there.
    expect(await as(sql, people.ben.user, (tx) => tx`UPDATE public.booking_pages SET group_id = ${sales}, title = 'Intro' WHERE id = ${page.intro} RETURNING id`)).toHaveLength(1)
    await sql`UPDATE public.booking_pages SET group_id = null WHERE id = ${page.intro}`
    // Never a group of another business.
    const theirs = await group('Theirs', elsewhere)
    await expect(sql`UPDATE public.booking_pages SET group_id = ${theirs} WHERE id = ${page.intro}`).rejects.toMatchObject({ code: '23514' })
  })

  it('counts visits to its page, and shows only its numbers', async () => {
    const headers = (ip: string) => new Headers({ 'x-forwarded-for': ip, 'x-real-ip': ip, 'user-agent': 'Mozilla/5.0 (Macintosh)' })
    const at = new Date('2026-12-29T12:00:00Z')
    const where = (await visitedPage('trio', 'sales'))!
    expect(where).toEqual({ businessId: biz, pageId: null, groupId: sales })
    expect(await countVisit(where, { headers: headers('203.0.113.1') }, at)).toBe(true)
    expect(await countVisit((await visitedPage('trio', null))!, { headers: headers('203.0.113.1') }, at)).toBe(true)
    expect(await countVisit((await visitedPage('trio', 'demo'))!, { headers: headers('203.0.113.1') }, at)).toBe(true)
    expect(await countVisit((await visitedPage('trio', 'intro'))!, { headers: headers('203.0.113.2') }, at)).toBe(true)
    expect(await sql`SELECT 1 FROM public.page_visits`).toHaveLength(4)
    const book = (id: string, host: string, hour: number) => sql`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type, created_at)
      VALUES (${biz}, ${id}, ${people[host].id}, ${people[host].user}, 'x', ${new Date(Date.UTC(2027, 0, 11, hour))}, ${new Date(Date.UTC(2027, 0, 11, hour, 30))}, 'Gus', 'gus@example.com', 'phone', ${at})`
    await book(page.demo, 'ann', 10)
    await book(page.intro, 'ben', 11)
    const count = (g: string | null) => analyticsFor({ businessId: biz, group: g, period: periodFor('30d', new Date('2026-12-29T18:00:00Z'), 'UTC'), timeZone: 'UTC' })
    const [all, ours, theirs] = [await count(null), await count(sales), await count(support)]
    expect([all.made, all.visitors.n]).toEqual([2, 2])
    expect([ours.made, ours.visitors.n]).toEqual([1, 1])
    expect([theirs.made, theirs.visitors.n]).toEqual([0, 0])
  })

  it('goes without taking anyone or anything with it, and people who leave the team leave it', async () => {
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${people.ann.id}`
    expect(await sql`SELECT 1 FROM public.team_group_members WHERE membership_id = ${people.ann.id}`).toHaveLength(0)
    await as(sql, people.adam.user, (tx) => tx`DELETE FROM public.team_groups WHERE id = ${sales}`)
    expect(await sql`SELECT group_id FROM public.booking_pages WHERE id = ${page.demo}`).toMatchObject([{ group_id: null }])
    expect(await movedLink('trio', 'sales')).toBeNull()
  })
})
