import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bookAction } from '@/app/b/[business]/[page]/actions'
import { sendAnswers } from '@/app/b/[business]/[page]/form-actions'
import { brokenRoutes } from '@/app/app/booking-pages/forms/broken'
import { adminDb } from '@/db/server'
import type { RouteRule } from '@/db/schema'
import type { RoutingFormInput } from '@/lib/booking/routing'
import { carriedTo, deleteForm, findPublicForm, formOf, routeTargets, saveForm } from '@/lib/booking/routing-forms'
import { availableStarts, findPublicPage, movedLink } from '@/lib/booking/server'
import { answersOf, resultsOf } from '@/lib/booking/routing-results'
import { clearVisitKeys, countFormStart } from '@/lib/booking/visits'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: vi.fn(async () => true), deliverEmail: vi.fn(async () => 'sent') }))
/** Who's answering, as far as we can tell. */
const browser = vi.hoisted(() => ({ headers: {} as Record<string, string>, user: undefined as string | undefined }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(browser.headers), cookies: async () => ({ set: vi.fn() }) }))

vi.mock('@/lib/workspace', () => ({ visitorId: async () => browser.user }))

describe.skipIf(!DB_URL)('routing forms (D-165)', () => {
  let sql: postgres.Sql
  let biz: string
  let elsewhere: string
  let owner: string
  const people: Record<string, string> = {}
  let sales: string
  let support: string
  let formId: string

  const size = { id: 'size00', label: 'How many people work there?', type: 'single' as const, options: ['1 to 50', 'More than 50'], required: true }
  const about = { id: 'about0', label: 'What do you need?', type: 'short' as const, options: [], required: false }
  const large = (to: RouteRule['to']): RouteRule => ({ id: 'large0', match: 'all', conditions: [{ question: size.id, test: 'any', values: ['More than 50'] }], to })
  const form = (over: Partial<RoutingFormInput> = {}): RoutingFormInput => ({ name: 'Talk to us', slug: 'talk', intro: null, askContact: true, questions: [size, about], rules: [large({ kind: 'page', pageId: sales, hostId: people.lead })], fallback: { kind: 'page', pageId: sales }, ...over })
  const fill = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f }
  const answer = (choice: string, over: Record<string, string> = {}) => sendAnswers('trio', 'talk', false, {}, fill({ name: 'Gus Moss', email: 'gus@example.com', q_size00: choice, q_about0: 'Prices', ...over }))
  const tokenIn = (state: Awaited<ReturnType<typeof answer>>) => new URL((state.next as { path: string }).path, 'https://x').searchParams.get('form')!
  const page = async (slug = 'sales') => (await findPublicPage('trio', slug))!

  beforeAll(async () => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    owner = await createUser(sql, 'olga@example.com', 'Olga Reyes')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', 'UTC') AS id`)[0].id)
    for (const name of ['lead', 'ann', 'ben']) {
      const user = await createUser(sql, `${name}@example.com`, name)
      people[name] = (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, 'coach', true) RETURNING id`)[0].id
    }
    const stranger = await createUser(sql, 'stan@example.com', 'Stan')
    elsewhere = await as(sql, stranger, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Elsewhere', 'elsewhere', 'UTC') AS id`)[0].id)
    const type = async (slug: string, host: string | null) => (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, ${slug}, ${slug}, 30, 'video_link', ${host}) RETURNING id`)[0].id as string
    sales = await type('sales', null)
    support = await type('support', people.ben)
    for (const id of Object.values(people)) await sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${sales}, ${id}, ${biz})`
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.bookings`
    await sql`DELETE FROM public.routing_forms`
    await sql`UPDATE public.booking_pages SET active = true`
    formId = (await saveForm(biz, form(), { by: owner })) as string
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('sends big companies to the sales lead, and anyone else to whoever’s free', async () => {
    const [start] = (await availableStarts((await page()).page, new Date(), new Date(Date.now() + 14 * 86_400_000))).starts
    const booked = async (token: string, email: string) => {
      await expect(bookAction('trio', 'sales', false, {}, fill({ start: start.toISOString(), name: 'Gus Moss', email, timezone: 'UTC', form: token }))).rejects.toMatchObject({ digest: expect.stringContaining('/trio/sales/booked/') })
      return (await sql`SELECT id, host_membership_id AS host, answers FROM public.bookings WHERE guest_email = ${email}`)[0]
    }
    const big = await answer('More than 50')
    expect(big.next).toEqual({ path: expect.stringMatching(/^\/trio\/sales\?form=/) })
    const carried = await carriedTo(await page(), tokenIn(big))
    expect([carried?.name, carried?.email, carried?.host?.id]).toEqual(['Gus Moss', 'gus@example.com', people.lead])
    const first = await booked(tokenIn(big), 'gus@example.com')
    expect(first.host).toBe(people.lead)
    // The answers are on the booking, without anyone being asked twice.
    expect(first.answers).toEqual([{ questionId: size.id, label: size.label, value: 'More than 50' }, { questionId: about.id, label: about.label, value: 'Prices' }])
    expect(await sql`SELECT rule_id, kind, booking_page_id, host_membership_id, booking_id FROM public.routing_responses`).toEqual([{ rule_id: 'large0', kind: 'page', booking_page_id: sales, host_membership_id: people.lead, booking_id: first.id }])

    // The lead is busy then, so a second big company can't have that time, but a small one can.
    const again = await bookAction('trio', 'sales', false, {}, fill({ start: start.toISOString(), name: 'Gia', email: 'gia@example.com', timezone: 'UTC', form: tokenIn(await answer('More than 50')) }))
    expect(again.taken).toBe(true)
    const small = await answer('1 to 50')
    expect((await carriedTo(await page(), tokenIn(small)))?.host).toBeUndefined()
    expect([people.ann, people.ben]).toContain((await booked(tokenIn(small), 'hal@example.com')).host)
  })

  it('counts how many people started, finished and booked, and where each answer sent them (D-166)', async () => {
    const from = (n: number) => { browser.headers = { 'x-forwarded-for': `203.0.113.${n}`, 'x-real-ip': `203.0.113.${n}`, 'user-agent': 'Mozilla/5.0 Safari' } }
    const begin = async () => countFormStart({ businessId: biz, formId }, { headers: new Headers(browser.headers), userId: browser.user })
    const [start] = (await availableStarts((await page()).page, new Date(), new Date(Date.now() + 14 * 86_400_000))).starts
    // One person starts twice and never finishes.
    from(1); expect(await begin()).toBe(await begin())
    // One finishes twice, and books.
    from(2); await begin(); await answer('1 to 50')
    const token = tokenIn(await answer('More than 50'))
    await expect(bookAction('trio', 'sales', false, {}, fill({ start: start.toISOString(), name: 'Gus Moss', email: 'gus@example.com', timezone: 'UTC', form: token }))).rejects.toMatchObject({ digest: expect.any(String) })
    // One finishes without us having heard that they started.
    from(3); await answer('1 to 50')
    // The owner tries it, and so does a robot. Nobody counts those, but their answers are kept.
    from(4); browser.user = owner; expect(await begin()).toBeNull(); await answer('1 to 50', { name: 'Olga' }); browser.user = undefined
    browser.headers['user-agent'] = 'Googlebot/2.1'; expect(await begin()).toBeNull()
    browser.headers = {}

    const period = { from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000) }
    const saved = (await formOf(biz, formId))!
    const r = await resultsOf(saved, period)
    expect([r.started, r.finished, r.booked]).toEqual([3, 2, 1])
    const lead = { place: 'sales with lead', bookable: true, n: 1, booked: 1 }
    const anyone = { place: 'sales', bookable: true, n: 2, booked: 0 }
    expect(r.rules).toEqual([{ rule: 1, went: [lead], n: 1, booked: 1 }, { rule: null, went: [anyone], n: 2, booked: 0 }])
    expect(r.questions).toEqual([{ id: size.id, label: size.label, answers: [{ value: '1 to 50', n: 2, booked: 0, went: [anyone] }, { value: 'More than 50', n: 1, booked: 1, went: [lead] }] }])
    const latest = await answersOf(formId, period, 10)
    expect(latest.map((a) => [a.name, a.place, Boolean(a.bookingId)])).toEqual([['Olga', 'sales', false], ['Gus Moss', 'sales', false], ['Gus Moss', 'sales with lead', true], ['Gus Moss', 'sales', false]])

    // A booking that's cancelled later was still made. One nobody paid for wasn't.
    await sql`UPDATE public.bookings SET status = 'expired'`
    expect((await resultsOf(saved, period)).booked).toBe(0)
    // Nothing from before the period, and after a day nothing that tells people apart.
    expect((await resultsOf(saved, { from: period.to, to: period.to })).started).toBe(0)
    await clearVisitKeys(new Date(Date.now() + 25 * 3600_000))
    expect(await sql`SELECT count(*)::int AS n FROM public.routing_starts WHERE visit_key IS NOT NULL`).toEqual([{ n: 0 }])
    await expect(as(sql, owner, (tx) => tx`SELECT * FROM public.routing_starts`)).rejects.toThrow(/permission denied/)
  })

  it('shows a message or sends them to a web page', async () => {
    await saveForm(biz, form({ rules: [large({ kind: 'message', text: 'Call us.' })], fallback: { kind: 'url', url: 'https://example.com/plans' } }), { id: formId, by: owner })
    expect((await answer('More than 50')).next).toEqual({ text: 'Call us.' })
    expect((await answer('1 to 50')).next).toEqual({ url: 'https://example.com/plans' })
  })

  it('asks for what’s missing, and keeps nothing until it’s all there', async () => {
    expect(await sendAnswers('trio', 'talk', false, {}, fill({ name: '', email: 'gus', q_about0: 'Prices' }))).toMatchObject({ errors: { name: 'Enter your name', email: 'Enter a valid email address', q_size00: 'Choose an option' }, values: { q_about0: ['Prices'] } })
    expect((await answer('1 to 50', { website: 'https://spam.example.com' })).next).toBeUndefined()
    expect(await sql`SELECT id FROM public.routing_responses`).toHaveLength(0)
    // Without the name and email questions, they aren't needed.
    await saveForm(biz, form({ askContact: false }), { id: formId, by: owner })
    expect((await sendAnswers('trio', 'talk', false, {}, fill({ q_size00: '1 to 50' }))).next).toBeTruthy()
  })

  it('goes to the fallback, then to everything there is to book, when an event type is turned off', async () => {
    await saveForm(biz, form({ rules: [large({ kind: 'page', pageId: support })] }), { id: formId, by: owner })
    expect((await answer('More than 50')).next).toEqual({ path: expect.stringContaining('/trio/support?form=') })
    await sql`UPDATE public.booking_pages SET active = false WHERE id = ${support}`
    expect((await answer('More than 50')).next).toEqual({ path: expect.stringContaining('/trio/sales?form=') })
    expect((await sql`SELECT rule_id FROM public.routing_responses ORDER BY created_at DESC LIMIT 1`)[0].rule_id).toBeNull()
    await sql`UPDATE public.booking_pages SET active = false`
    expect((await answer('More than 50')).next).toEqual({ path: '/trio' })
    expect(brokenRoutes((await formOf(biz, formId))!, await routeTargets(biz))).toHaveLength(2)
  })

  it('only carries answers for a day, to the same business, with a token nobody can make up', async () => {
    const token = tokenIn(await answer('More than 50'))
    const pub = await page()
    expect(await carriedTo(pub, token)).toBeTruthy()
    expect(await carriedTo(pub, token, new Date(Date.now() + 25 * 3600_000))).toBeNull()
    expect(await carriedTo(pub, `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`)).toBeNull()
    expect(await carriedTo({ ...pub, business: { ...pub.business, id: elsewhere } }, token)).toBeNull()
    // On another event type the answers count, but not who the form chose.
    expect((await carriedTo(await page('support'), token))?.host).toBeUndefined()
    // Someone who stopped taking these bookings isn't chosen any more.
    await sql`DELETE FROM public.booking_page_hosts WHERE booking_page_id = ${sales} AND membership_id = ${people.lead}`
    expect((await carriedTo({ ...pub, hosts: pub.hosts.filter((h) => h.id !== people.lead) }, token))?.host).toBeUndefined()
    await sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${sales}, ${people.lead}, ${biz})`
  })

  it('never shares a link with an event type or a group, and keeps its old ones', async () => {
    const taken = { cause: { code: '23505' } }
    await expect(saveForm(biz, form({ slug: 'sales' }), { by: owner })).rejects.toMatchObject(taken)
    await expect(saveForm(biz, form(), { by: owner })).rejects.toMatchObject(taken)
    await expect(sql`UPDATE public.booking_pages SET slug = 'talk' WHERE id = ${support}`).rejects.toMatchObject({ code: '23505', constraint_name: 'booking_pages_business_slug_key', message: 'A form has that link' })
    await expect(sql`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${biz}, 'Talk', 'talk')`).rejects.toMatchObject({ code: '23505', constraint_name: 'team_groups_business_slug_key' })
    await saveForm(biz, form({ slug: 'hello' }), { id: formId, by: owner })
    expect(await movedLink('trio', 'talk')).toEqual({ business: 'trio', page: 'hello' })
    expect((await answer('1 to 50')).next).toBeTruthy()
    // Until something else takes it.
    await sql`INSERT INTO public.team_groups (business_id, name, slug) VALUES (${biz}, 'Talk', 'talk')`
    expect(await movedLink('trio', 'talk')).toBeNull()
    await sql`DELETE FROM public.team_groups`
    expect(await findPublicForm('elsewhere', 'hello')).toBeNull()
  })

  it('belongs to one business', async () => {
    const theirs = (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type) VALUES (${elsewhere}, 'sales', 'Sales', 30, 'phone') RETURNING id`)[0].id
    expect(await saveForm(biz, form({ fallback: { kind: 'page', pageId: theirs } }), { by: owner })).toBe(false)
    expect(await saveForm(biz, form({ rules: [large({ kind: 'page', pageId: support, hostId: people.ann })] }), { by: owner })).toBe(false)
    expect(await saveForm(elsewhere, form({ rules: [], fallback: { kind: 'message', text: 'Hi' } }), { id: formId, by: owner })).toBeNull()
    expect(await deleteForm(elsewhere, formId)).toBe(false)
    // Nobody reads answers around the server, not even the owner.
    for (const table of ['routing_forms', 'routing_responses', 'old_form_links']) await expect(as(sql, owner, (tx) => tx`SELECT * FROM public.${tx(table)}`)).rejects.toThrow(/permission denied/)
    await answer('1 to 50')
    expect(await deleteForm(biz, formId)).toBe(true)
    expect(await sql`SELECT id FROM public.routing_responses`).toHaveLength(0)
  })
})
