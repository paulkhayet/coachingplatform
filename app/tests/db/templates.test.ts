import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { adminDb } from '@/db/server'
import { deleteTemplate, giveTemplates, personSlug, saveTemplate, type TemplateInput, type TemplateSettings } from '@/lib/booking/templates'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

const SETTINGS: TemplateSettings = {
  title: 'Intro call', description: null, durationMinutes: 30, lengths: [], priceCents: null, refundCutoffHours: 24, places: null, hours: null, reminders: null, reminderNote: null, emails: [],
  locationType: 'phone', locationDetail: 'I’ll call you.', minNoticeMinutes: 240, windowDays: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, maxPerDay: null, maxPerWeek: null, maxPerMonth: null, cancelPolicy: null, afterUrl: null, afterLinks: [], askNotes: true, allowOthers: false, needsApproval: false, unlisted: false, questions: [],
}

// Event types that are set up once and given to people (D-157).
describe.skipIf(!DB_URL)('templates (D-157)', () => {
  let sql: postgres.Sql
  let biz: { id: string; canGive: boolean }
  let sales: string
  const people: Record<string, { user: string; id: string }> = {}
  type Tx = postgres.TransactionSql
  const by = <T>(who: string, fn: (tx: Tx) => Promise<T>) => as(sql, people[who].user, fn)
  const denied = { code: '42501' }
  const input = (change: Partial<TemplateInput> = {}, settings: Partial<TemplateSettings> = {}): TemplateInput => ({ settings: { ...SETTINGS, ...settings }, slug: 'intro-call', locked: ['length'], everyone: false, people: [], groups: [sales], ...change })
  const copies = async () => (await sql`SELECT p.*, u.full_name FROM public.booking_pages p JOIN public.memberships m ON m.id = p.host_membership_id JOIN public.profiles u ON u.id = m.user_id WHERE p.template_id IS NOT NULL ORDER BY p.slug`)
  const edit = (who: string, id: string, change: Record<string, unknown>) => by(who, (tx) => tx`UPDATE public.booking_pages SET ${tx(change as never)} WHERE id = ${id} RETURNING id`)

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.businesses`
    await sql`DELETE FROM auth.users`
    const owner = await createUser(sql, 'olga@example.com', 'Olga Ek')
    const id = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    biz = { id, canGive: true }
    people.olga = { user: owner, id: (await sql`SELECT id FROM public.memberships WHERE business_id = ${id}`)[0].id }
    for (const [who, name] of [['ana', 'Ana López'], ['ben', 'Ben Oh'], ['cat', 'Cat Li']]) {
      const user = await createUser(sql, `${who}@example.com`, name)
      people[who] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${id}, ${user}, 'coach', true) RETURNING id`)[0].id }
    }
    ;[{ id: sales }] = await sql`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${id}, 'Sales', 'sales') RETURNING id`
    for (const who of ['ana', 'ben']) await sql`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${sales}, ${people[who].id}, ${id})`
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('gives everyone in a group their own, and changes the length for all of them at once', async () => {
    const id = (await saveTemplate(biz, input()))!
    expect(await copies()).toMatchObject([
      { slug: 'intro-call-ana-lopez', title: 'Intro call', duration_minutes: 30, active: true, group_id: sales, host_membership_id: people.ana.id },
      { slug: 'intro-call-ben-oh', host_membership_id: people.ben.id },
    ])
    const [ana] = await copies()
    expect(await edit('ana', ana.id, { title: 'Hello from Ana', location_detail: 'Call me', slug: 'ana' })).toHaveLength(1)
    await saveTemplate(biz, input({}, { title: 'First call', durationMinutes: 45 }), { id })
    // Hers to change, so hers to keep. The length isn't.
    expect(await copies()).toMatchObject([{ slug: 'ana', title: 'Hello from Ana', location_detail: 'Call me', duration_minutes: 45 }, { slug: 'intro-call-ben-oh', title: 'Intro call', duration_minutes: 45 }])
  })

  it('doesn’t let anyone change what’s kept the same, the owner included', async () => {
    await saveTemplate(biz, input({ locked: ['length', 'where'] }))
    const [ana] = await copies()
    for (const who of ['ana', 'olga']) {
      for (const change of [{ duration_minutes: 15 }, { price_cents: 100 }, { lengths: sql.json([{ minutes: 5, priceCents: null }]) }, { location_detail: 'Mine' }, { places: 5 }, { template_id: null }, { host_membership_id: people.olga.id }]) {
        await expect(edit(who, ana.id, change)).rejects.toMatchObject(denied)
      }
      expect(await edit(who, ana.id, { active: false, description: 'Hi', max_per_day: 3, group_id: null })).toHaveLength(1)
    }
    // Nor call something of their own a copy.
    await expect(by('cat', (tx) => tx`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id, template_id) VALUES (${biz.id}, 'cats', 'Cat', 30, 'phone', ${people.cat.id}, ${ana.template_id})`)).rejects.toMatchObject(denied)
    for (const who of ['ana', 'olga']) {
      await expect(by(who, (tx) => tx`UPDATE public.event_type_templates SET locked_columns = '{}'`)).rejects.toMatchObject(denied)
      await expect(by(who, (tx) => tx`DELETE FROM public.event_type_template_targets`)).rejects.toMatchObject(denied)
    }
  })

  it('follows who’s in the group, and who joins the team', async () => {
    await saveTemplate(biz, input())
    await sql`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${sales}, ${people.cat.id}, ${biz.id})`
    await sql`DELETE FROM public.team_group_members WHERE membership_id = ${people.ben.id}`
    await giveTemplates(biz)
    expect((await copies()).map((c) => c.full_name)).toEqual(['Ana López', 'Cat Li'])
    // Ben keeps his, as an ordinary one he can change.
    const [bens] = await sql`SELECT id, template_id FROM public.booking_pages WHERE host_membership_id = ${people.ben.id}`
    expect(bens.template_id).toBeNull()
    expect(await edit('ben', bens.id, { duration_minutes: 20 })).toHaveLength(1)
    // Asking again changes nothing.
    await giveTemplates(biz)
    expect(await copies()).toHaveLength(2)

    const id = (await saveTemplate(biz, input({ slug: 'all', everyone: true, groups: [] })))!
    const dan = await createUser(sql, 'dan@example.com', 'Dan Dee')
    await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz.id}, ${dan}, 'coach', true)`
    await giveTemplates({ ...biz, canGive: false })
    expect((await copies()).filter((c) => c.template_id === id)).toHaveLength(4)
    await giveTemplates(biz)
    expect((await copies()).filter((c) => c.template_id === id).map((c) => c.slug)).toEqual(['all-ana-lopez', 'all-ben-oh', 'all-cat-li', 'all-dan-dee', 'all-olga-ek'])
  })

  it('gives someone in a group and chosen by name just one', async () => {
    await saveTemplate(biz, input({ people: [people.ana.id, people.cat.id, crypto.randomUUID()] }))
    expect((await copies()).map((c) => [c.full_name, c.group_id])).toEqual([['Ana López', sales], ['Ben Oh', sales], ['Cat Li', null]])
  })

  it('leaves ordinary event types behind when it’s taken away', async () => {
    const id = (await saveTemplate(biz, input()))!
    expect(await deleteTemplate(crypto.randomUUID(), id)).toBe(false)
    expect(await deleteTemplate(biz.id, id)).toBe(true)
    expect(await copies()).toHaveLength(0)
    const [ana] = await sql`SELECT id, active FROM public.booking_pages WHERE slug = 'intro-call-ana-lopez'`
    expect(ana.active).toBe(true)
    expect(await edit('ana', ana.id, { duration_minutes: 15 })).toHaveLength(1)
  })

  it('keeps group events whole, so a copy can’t end up half of one', async () => {
    const id = (await saveTemplate(biz, input({ locked: ['guests'] }, { needsApproval: true })))!
    const [ana] = await copies()
    await expect(edit('ana', ana.id, { places: 10 })).rejects.toMatchObject(denied)
    expect(await edit('ana', ana.id, { lengths: sql.json([{ minutes: 15, priceCents: null }, { minutes: 30, priceCents: null }]) })).toHaveLength(1)
    // Now it's for several guests at once, which takes the lengths she added with it.
    await saveTemplate(biz, input({ locked: ['guests'] }, { places: 8 }), { id })
    expect(await copies()).toMatchObject([{ places: 8, lengths: [], needs_approval: false }, { places: 8 }])
  })

  it('sends the same emails for a whole team (D-159)', async () => {
    const thanks = { id: 'thanks', on: 'after' as const, minutes: 60, subject: 'Thank you', body: 'Hi', again: false, since: 1 }
    const id = (await saveTemplate(biz, input({ locked: ['emails'] }, { emails: [thanks] })))!
    const [ana] = await copies()
    expect(ana.emails).toEqual([thanks])
    await expect(edit('ana', ana.id, { emails: sql.json([]) })).rejects.toMatchObject(denied)
    expect(await edit('ana', ana.id, { duration_minutes: 20 })).toHaveLength(1)
    await saveTemplate(biz, input({ locked: ['emails'] }, { emails: [{ ...thanks, subject: 'Thanks so much' }] }), { id })
    expect((await copies()).map((c) => [c.emails[0].subject, c.duration_minutes])).toEqual([['Thanks so much', 20], ['Thanks so much', 30]])
    // Each person's own again once the template lets go of them.
    await saveTemplate(biz, input({ locked: [] }, { emails: [] }), { id })
    expect(await edit('ana', ana.id, { emails: sql.json([{ ...thanks, subject: 'Ana says thanks' }]) })).toHaveLength(1)
    expect((await copies()).map((c) => c.emails[0].subject)).toEqual(['Ana says thanks', 'Thanks so much'])
  })

  it('makes one copy each when it’s saved twice at once, and stays inside the business', async () => {
    const id = (await saveTemplate(biz, input()))!
    await sql`INSERT INTO public.team_group_members (group_id, membership_id, business_id) VALUES (${sales}, ${people.cat.id}, ${biz.id})`
    await Promise.all([saveTemplate(biz, input(), { id }), giveTemplates(biz), saveTemplate(biz, input(), { id })])
    expect(await copies()).toHaveLength(3)
    expect(await saveTemplate({ id: crypto.randomUUID(), canGive: true }, input(), { id })).toBeNull()
    const outsider = await createUser(sql, 'out@example.com', 'Out')
    expect(await as(sql, outsider, (tx) => tx`SELECT 1 FROM public.event_type_templates`)).toHaveLength(0)
    expect(await by('ana', (tx) => tx`SELECT 1 FROM public.event_type_templates`)).toHaveLength(1)
  })

  it('makes links that fit and don’t clash', () => {
    expect(personSlug('intro', 'Zoë O’Neil', new Set(['intro-zoe-o-neil']))).toBe('intro-zoe-o-neil-2')
    expect(personSlug('x'.repeat(50), 'A Very Long Name That Goes On And On For Ever', new Set())).toHaveLength(50)
    expect(personSlug('intro', '李雷', new Set())).toBe('intro-team')
  })
})
