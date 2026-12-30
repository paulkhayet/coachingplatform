import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import { periodFor } from '@/lib/booking/analytics-view'
import { clearVisitKeys } from '@/lib/booking/visits'
import { companyNumbers, markAnswered, needsAttention, newestAccounts } from '@/lib/company/numbers'
import { countSiteVisit, linkSignUp } from '@/lib/company/visits'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

const signedIn = vi.hoisted(() => ({ user: null as null | { id: string; email?: string; email_confirmed_at?: string } }))
vi.mock('@/lib/workspace', () => ({ getUser: async () => signedIn.user }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const LA = 'America/Los_Angeles'
const now = new Date('2027-02-10T20:00:00Z')
const days = (n: number) => new Date(now.getTime() + n * 86_400_000)
const guest = (ip: string, agent = 'Mozilla/5.0 (iPhone) Safari/605') => new Headers({ 'x-forwarded-for': ip, 'user-agent': agent })

describe.skipIf(!DB_URL)('how schedulefa.st is doing (D-147)', () => {
  let sql: postgres.Sql
  let hour = 0
  type Person = { id: string; account: string; member: string }

  const person = async (name: string, joined: Date, { confirmed = true, account = true } = {}): Promise<Person> => {
    const id = await createUser(sql, `${name}@example.com`, name)
    await sql`UPDATE auth.users SET email_confirmed_at = ${confirmed ? joined : null} WHERE id = ${id}`
    await sql`UPDATE public.profiles SET created_at = ${joined} WHERE id = ${id}`
    if (!account) return { id, account: '', member: '' }
    const biz = await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account(${name}, ${`${name}-page`}, ${LA}) AS id`)[0].id)
    const [m] = await sql`SELECT id FROM public.memberships WHERE business_id = ${biz}`
    return { id, account: biz, member: m.id }
  }
  const book = async (p: Person, over: Record<string, unknown> = {}) => {
    const starts = new Date(Date.UTC(2027, 3, 1) + 3_600_000 * hour++)
    const row = { business_id: p.account, host_membership_id: p.member, host_user_id: p.id, title: 'Intro', starts_at: starts, ends_at: new Date(starts.getTime() + 1_800_000), guest_name: 'Secret Guest', guest_email: 'guest@example.org', location_type: 'phone', created_at: days(-1), ...over }
    return (await sql`INSERT INTO public.bookings ${sql(row as unknown as Record<string, string>)} RETURNING id`)[0].id as string
  }
  let sale = 0
  const buy = (p: Person, over: Record<string, unknown> = {}) => sql`INSERT INTO public.licenses ${sql({ business_id: p.account, product: 'pro', source: 'stripe', livemode: false, amount_cents: 4900, stripe_checkout_session_id: `cs_${++sale}`, created_at: days(-1), ...over } as unknown as Record<string, string>)}`
  const numbers = () => companyNumbers(periodFor('30d', now, LA), LA)

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64')
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  beforeEach(async () => {
    vi.unstubAllEnvs()
    vi.stubEnv('COMPANY_OWNERS', ' Boss@example.com, partner@example.com')
    vi.stubEnv('ZOOM_TESTERS', 'zoom@example.com')
    vi.stubEnv('GOOGLE_CALENDAR_TESTERS', '')
    vi.stubEnv('COMPANY_LEAVE_OUT', '')
    signedIn.user = null
    for (const t of ['public.site_visits', 'public.contact_requests', 'public.rate_limits', 'public.businesses', 'auth.users']) await sql.unsafe(`DELETE FROM ${t}`)
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('is only there for whoever runs it, by an address they’ve confirmed', async () => {
    const { requireCompany, runsCompany } = await import('@/lib/company/access')
    const { answered } = await import('@/app/app/company/actions')
    const confirmed = { id: 'x', email_confirmed_at: '2026-01-01' }
    expect([null, { id: 'x' }, { ...confirmed, email: 'someone@example.com' }, { id: 'x', email: 'boss@example.com' }, { ...confirmed, email: '' }].map((u) => runsCompany(u))).toEqual(Array(5).fill(false))
    expect(runsCompany({ ...confirmed, email: 'BOSS@example.com' })).toBe(true)
    const [m] = await sql`INSERT INTO public.contact_requests (name, email, organization, team_size, message) VALUES ('Ada', 'ada@example.org', '', '', 'Hello') RETURNING id`
    const form = new FormData(); form.set('id', m.id)
    signedIn.user = { ...confirmed, email: 'someone@example.com' }
    await expect(requireCompany()).rejects.toThrow('not found')
    await expect(answered(form)).rejects.toThrow('not found')
    expect((await needsAttention(now)).messages.total).toBe(1)
    signedIn.user = { ...confirmed, email: 'boss@example.com' }
    await answered(new FormData())
    expect((await needsAttention(now)).messages.total).toBe(1)
    await answered(form)
    expect((await needsAttention(now)).messages).toEqual({ total: 0, newest: [] })
    // With nobody listed, nobody gets in.
    vi.stubEnv('COMPANY_OWNERS', '')
    await expect(requireCompany()).rejects.toThrow('not found')
  })

  it('is all zeros before anyone comes', async () => {
    expect(await numbers()).toEqual({
      signUps: { n: 0, before: 0, days: [] }, steps: { confirmed: 0, setUp: 0, calendar: 0, opened: 0, booked: 0, paid: 0 }, visitors: { n: 0, before: 0, openedSignUp: 0, signedUp: 0, days: [] }, sources: [],
      bookings: { n: 0, before: 0, accounts: 0, accountsBefore: 0, days: [] },
      sales: { cents: 0, before: 0, days: [], pro: { n: 0, cents: 0 }, team: { n: 0, seats: 0, cents: 0 }, refunded: { n: 0, cents: 0 }, ever: { cents: 0, accounts: 0 } },
      now: { accounts: 0, teams: 0, pro: 0, team: 0, given: 0, calendars: 0, zoom: 0, payments: 0 },
    })
    expect(await newestAccounts(5)).toEqual({ total: 0, people: [] })
  })

  it('counts who signed up and how far they’ve got, without us, reviewers or invited people', async () => {
    const ann = await person('ann', days(-3))
    const bea = await person('bea', days(-2))
    await person('cal', days(-1), { account: false })
    await person('dee', days(-1), { account: false, confirmed: false })
    await person('old', days(-45))
    for (const us of ['boss', 'zoom']) await book(await person(us, days(-2)))
    const invited = await person('ivy', days(-1), { account: false })
    await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${ann.account}, ${invited.id}, 'coach')`
    // What's left of someone who deleted their account.
    await sql`INSERT INTO auth.users (email) VALUES (null)`
    await sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes) VALUES ('google', ${ann.id}, 'ann@example.net', '1', '{}')`
    await sql`INSERT INTO public.page_visits (business_id, on_index, visitor) VALUES (${ann.account}, true, gen_random_uuid()), (${bea.account}, true, gen_random_uuid())`
    await book(ann)
    await book(ann, { status: 'cancelled', cancelled_by: 'guest' })
    // Trying out her own page, a request she turned down, and one nobody paid for.
    await book(bea, { guest_email: 'BEA@example.com' })
    await book(bea, { status: 'cancelled', cancelled_by: 'business', needs_approval: true })
    await book(bea, { status: 'expired', payment_status: 'pending', price_cents: 100 })
    await buy(ann)
    const c = await numbers()
    expect(c.signUps).toEqual({ n: 4, before: 1, days: expect.any(Array) })
    expect(c.signUps.days.reduce((n, d) => n + d.n, 0)).toBe(4)
    expect(c.steps).toEqual({ confirmed: 3, setUp: 2, calendar: 1, opened: 2, booked: 1, paid: 1 })
    expect(c.bookings).toMatchObject({ n: 2, before: 0, accounts: 1 })
    expect(c.now).toMatchObject({ accounts: 3, teams: 0, pro: 1, calendars: 1 })
    // One she adds for a guest is a booking, but nobody came by themselves.
    await book(bea, { added_by: bea.id })
    expect(await numbers()).toMatchObject({ bookings: { n: 3, accounts: 2 }, steps: { booked: 1 } })

    const { total, people } = await newestAccounts(3)
    expect([total, people.map((p) => p.name)]).toEqual([5, [expect.stringMatching(/cal|dee/), expect.stringMatching(/cal|dee/), 'bea']])
    const all = (await newestAccounts(50)).people
    expect(all.find((p) => p.name === 'ann')).toMatchObject({ email: 'ann@example.com', account: { slug: 'ann-page' }, plan: 'Pro', paid: true, bookings: 2, progress: { confirmed: true, setUp: true, calendar: true, opened: true, booked: true } })
    expect(all.find((p) => p.name === 'dee')).toMatchObject({ account: null, plan: 'Free', paid: false, bookings: 0, progress: { confirmed: false, setUp: false } })
    // Nothing about guests, or the Google account behind a calendar.
    expect(JSON.stringify([c, all, await needsAttention(now)])).not.toMatch(/Secret Guest|guest@example\.org|example\.net/)
    vi.stubEnv('COMPANY_LEAVE_OUT', 'ANN@example.com')
    expect(await numbers()).toMatchObject({ signUps: { n: 3 }, bookings: { n: 1 }, sales: { cents: 0, ever: { cents: 0 } } })
  })

  it('adds up sales, less what was refunded, and leaves out test and free ones', async () => {
    const [ann, bea, cy, dan] = [await person('ann', days(-50)), await person('bea', days(-50)), await person('cy', days(-50)), await person('dan', days(-50))]
    await sql`UPDATE public.businesses SET kind = 'business' WHERE id = ${bea.account}`
    await buy(ann)
    await buy(bea, { product: 'team', seats: 3, amount_cents: 9700, created_at: days(-2) })
    await buy(bea, { product: 'team', seats: 2, amount_cents: 4800, created_at: days(-40) })
    await buy(cy, { status: 'refunded', refunded_at: days(-1) })
    await buy(cy, { livemode: true })
    await buy(dan, { source: 'complimentary', stripe_checkout_session_id: null, amount_cents: 0 })
    const { sales, now: today } = await numbers()
    expect(sales).toMatchObject({ cents: 14600, before: 4800, pro: { n: 1, cents: 4900 }, team: { n: 1, seats: 3, cents: 9700 }, refunded: { n: 1, cents: 4900 }, ever: { cents: 19400, accounts: 2 } })
    expect(sales.days.sort((a, b) => a.day.localeCompare(b.day))).toEqual([{ day: '2027-02-08', cents: 9700 }, { day: '2027-02-09', cents: 4900 }])
    expect(today).toMatchObject({ accounts: 4, teams: 1, pro: 1, team: 1, given: 1 })
    const plans = Object.fromEntries((await newestAccounts(9)).people.map((p) => [p.name, [p.plan, p.paid]]))
    expect(plans).toEqual({ ann: ['Pro', true], bea: ['Team', true], cy: ['Free', false], dan: ['Pro', false] })
  })

  it('counts our own visitors once a day, and which of them signed up', async () => {
    expect(await countSiteVisit({ source: 'instagram' }, guest('203.0.113.1'), now)).toBe(true)
    await countSiteVisit({ signUp: true }, guest('203.0.113.1'), now)
    await countSiteVisit({ source: 'google' }, guest('203.0.113.2'), now)
    await countSiteVisit({}, guest('203.0.113.1'), days(-1))
    await countSiteVisit({}, guest('203.0.113.1'), days(-40))
    expect(await countSiteVisit({}, guest('203.0.113.3', 'Googlebot/2.1'), now)).toBe(false)
    const ann = await person('ann', now, { account: false })
    await linkSignUp(ann.id, guest('203.0.113.1'), now)
    // Again, from somewhere we've never seen, and with the id Supabase makes up for an address it knows already.
    await linkSignUp(ann.id, guest('203.0.113.2'), now)
    await linkSignUp('00000000-0000-4000-8000-000000000000', guest('203.0.113.2'), now)
    // Someone who joined long ago and adds a business today isn't a new sign-up.
    const old = await person('old', days(-9), { account: false })
    await linkSignUp(old.id, guest('203.0.113.2'), now)
    const c = await companyNumbers(periodFor('30d', new Date(now.getTime() + 60_000), LA), LA)
    expect(c.visitors).toMatchObject({ n: 3, before: 1, openedSignUp: 1, signedUp: 1 })
    expect(c.sources).toEqual([{ source: 'Google', n: 1, signedUp: 0 }, { source: 'Instagram', n: 1, signedUp: 1 }, { source: null, n: 1, signedUp: 0 }])
    expect((await newestAccounts(9)).people.map((p) => [p.name, p.source])).toEqual([['ann', 'Instagram'], ['old', null]])
    // Who they were is gone after a day. What brought ann in stays until she leaves.
    await clearVisitKeys(new Date(now.getTime() + 86_400_001))
    expect(await sql`SELECT 1 FROM public.site_visits WHERE visitor_key IS NOT NULL`).toHaveLength(0)
    await sql`DELETE FROM auth.users WHERE id = ${ann.id}`
    expect(await sql`SELECT count(*)::int AS n, count(user_id)::int AS linked FROM public.site_visits`).toEqual([{ n: 4, linked: 0 }])
    await clearVisitKeys(days(26 * 31))
    expect(await sql`SELECT 1 FROM public.site_visits`).toHaveLength(0)
  })

  it('says what needs attention', async () => {
    const ann = await person('ann', days(-3))
    const boss = await person('boss', days(-3))
    for (const p of [ann, boss]) await sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, status) VALUES ('google', ${p.id}, ${`${p.id}@example.net`}, ${p.id}, '{}', 'needs_reconnect')`
    await sql`INSERT INTO public.zoom_connections (user_id, zoom_user_id, zoom_email) VALUES (${ann.id}, 'z', 'ann@example.net')`
    const id = await book(ann, { calendar_sync_error: 'It didn’t work' })
    await book(ann, { meeting_error: 'No link', starts_at: days(-2), ends_at: days(-1.9) }) // Over.
    await sql`INSERT INTO public.unsent_emails (key, business_id, booking_id, booking_state, recipient, message, created_at) VALUES ('k', ${ann.account}, ${id}, 's', 'guest@example.org', '{}', ${days(-1)})`
    for (let i = 0; i < 12; i++) await sql`INSERT INTO public.contact_requests (name, email, organization, team_size, created_at) VALUES (${`P${i}`}, 'p@example.org', '', '', ${days(-i)})`
    const a = await needsAttention(now)
    expect(a).toMatchObject({ emails: { n: 1 }, connections: [{ name: 'ann', what: 'Google Calendar' }], bookings: { n: 1, accounts: 1 }, messages: { total: 12 } })
    expect(new Date(a.emails.since!)).toEqual(days(-1))
    expect(a.messages.newest.map((m) => m.name)).toEqual(Array.from({ length: 5 }, (_, i) => `P${i}`))
    await markAnswered(a.messages.newest[0].id)
    expect((await needsAttention(now)).messages).toMatchObject({ total: 11, newest: [{ name: 'P1' }, ...Array(4).fill({})] })
  })

  it('is closed to everyone but the server', async () => {
    const ann = await person('ann', now)
    for (const who of [null, ann.id]) for (const t of ['site_visits', 'contact_requests']) await expect(as(sql, who, (tx) => tx.unsafe(`SELECT * FROM public.${t}`))).rejects.toThrow(/permission denied/)
  })
})
