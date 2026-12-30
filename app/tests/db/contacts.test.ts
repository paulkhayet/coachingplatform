import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Contacts are the people who have booked (D-169), seen by whoever can see those bookings, with notes the team keeps.
describe.skipIf(!DB_URL)('contacts', () => {
  let sql: postgres.Sql
  let [olga, mel, rival]: string[] = []
  let [biz, other]: string[] = []
  let host: { id: string; user: string }
  let theirHost: { id: string; user: string }

  const book = async (start: string, over: Record<string, unknown> = {}, who = host, where = biz) => {
    const row = { business_id: where, host_membership_id: who.id, host_user_id: who.user, title: 'Intro', starts_at: start, ends_at: new Date(Date.parse(start) + 1_800_000).toISOString(), guest_name: 'Ada Moss', guest_email: 'ada@example.com', location_type: 'phone', ...over }
    return (await sql`INSERT INTO public.bookings ${sql(row)} RETURNING id`)[0].id as string
  }
  const contacts = (user: string | null, where = biz) => as(sql, user, (tx) => tx`SELECT * FROM public.contacts(${where}) ORDER BY latest_at DESC`)
  const theirs = (user: string, id: string) => as(sql, user, (tx) => tx`SELECT id FROM public.contact_bookings(${id}) ORDER BY starts_at`).then((r) => r.map((b) => b.id))
  const note = (user: string, email: string, text = 'Likes mornings', where = biz) => as(sql, user, (tx) => tx`INSERT INTO public.contact_notes (business_id, guest_email, note, updated_by) VALUES (${where}, ${email}, ${text}, ${user}) RETURNING note`)
  const notes = (user: string | null) => as(sql, user, (tx) => tx`SELECT guest_email, note FROM public.contact_notes`)

  beforeAll(async () => {
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    olga = await createUser(sql, 'olga@example.com', 'Olga Reyes')
    mel = await createUser(sql, 'mel@example.com', 'Mel Ito')
    rival = await createUser(sql, 'rival@example.com', 'Rival')
    const make = (user: string, name: string, slug: string) => as(sql, user, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business(${name}, ${slug}, 'UTC') AS id`)[0].id)
    biz = await make(olga, 'Quartet', 'quartet')
    other = await make(rival, 'Rival Co', 'rival-co')
    const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${mel}, 'coach', true) RETURNING id`
    host = { id: m.id, user: mel }
    theirHost = { id: (await sql`SELECT id FROM public.memberships WHERE business_id = ${other}`)[0].id, user: rival }
  })
  afterAll(() => sql?.end())

  it('is one row for each email address, with what they’ve booked and the details they gave last', async () => {
    const old = await book('2025-03-03T10:00:00Z', { created_at: '2025-03-01', guest_phone: '555 010 0101' })
    const next = await book('2035-03-05T10:00:00Z', { created_at: '2025-03-04', guest_name: 'Ada Moss-Lee', guest_email: 'ADA@example.com' })
    const later = await book('2035-03-06T10:00:00Z', { created_at: '2025-03-03' })
    const gone = await book('2035-03-07T10:00:00Z', { created_at: '2025-03-02', status: 'cancelled' })
    // None of these is a booking: a hold nobody paid for, and another host's row for a meeting she's already in.
    await book('2035-03-08T10:00:00Z', { status: 'expired' })
    const [owner] = await sql`SELECT id FROM public.memberships WHERE user_id = ${olga}`
    await book('2035-03-05T10:00:00Z', { main_booking_id: next }, { id: owner.id, user: olga })
    // Someone who only asked, and was never answered, is still someone to get back to.
    await book('2035-04-01T10:00:00Z', { created_at: '2025-02-01', guest_name: 'Bo Hill', guest_email: 'bo@example.com', status: 'expired', needs_approval: true })

    const all = await contacts(olga)
    expect(all.map((c) => ({ ...c, next_at: c.next_at?.toISOString(), last_at: c.last_at?.toISOString(), latest_at: undefined }))).toEqual([
      { id: next, guest_name: 'Ada Moss-Lee', guest_email: 'ada@example.com', guest_phone: '555 010 0101', booked: 3, next_at: '2035-03-05T10:00:00.000Z', last_at: '2025-03-03T10:00:00.000Z', latest_at: undefined },
      { id: expect.any(String), guest_name: 'Bo Hill', guest_email: 'bo@example.com', guest_phone: null, booked: 0, next_at: undefined, last_at: undefined, latest_at: undefined },
    ])
    // Any booking of hers leads to all of them.
    expect(await theirs(mel, old)).toEqual([old, next, later, gone])
    expect(await theirs(mel, gone)).toEqual([old, next, later, gone])
  })

  it('is only for people who can see the bookings', async () => {
    const elsewhere = await book('2035-05-01T10:00:00Z', {}, theirHost, other)
    expect(await contacts(mel)).toHaveLength(2)
    expect(await contacts(rival)).toEqual([])
    expect(await contacts(rival, other)).toHaveLength(1)
    const [ada] = await contacts(olga)
    expect(await theirs(rival, ada.id)).toEqual([])
    // The same person with another business is another contact, and neither shows up on the other's page.
    expect(await theirs(rival, elsewhere)).toEqual([elsewhere])
    await expect(contacts(null)).rejects.toThrow(/permission denied/)
  })

  it('shares notes with everyone who can see their bookings, and nobody else', async () => {
    await note(mel, 'ada@example.com')
    expect(await notes(olga)).toEqual([{ guest_email: 'ada@example.com', note: 'Likes mornings' }])
    expect(await notes(rival)).toEqual([])
    await expect(notes(null)).rejects.toThrow(/permission denied/)
    await as(sql, olga, (tx) => tx`UPDATE public.contact_notes SET note = 'Likes afternoons', updated_by = ${olga} WHERE guest_email = 'ada@example.com'`)
    expect(await notes(mel)).toEqual([{ guest_email: 'ada@example.com', note: 'Likes afternoons' }])
    // Nobody can sign someone else's name, write about a stranger, or write in another business.
    await expect(as(sql, mel, (tx) => tx`UPDATE public.contact_notes SET note = 'x', updated_by = ${olga}`)).rejects.toThrow(/row-level security/)
    await expect(note(mel, 'stranger@example.com')).rejects.toThrow(/row-level security/)
    await expect(note(rival, 'ada@example.com')).rejects.toThrow(/row-level security/)
    await expect(note(rival, 'ada@example.com', 'Ours', other)).resolves.toHaveLength(1)
    expect(await notes(olga)).toHaveLength(1)
    // Someone who has left sees nothing.
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${host.id}`
    expect([await notes(mel), await contacts(mel)]).toEqual([[], []])
  })

  it('keeps notes short enough, and the email tidy', async () => {
    await book('2035-06-01T10:00:00Z', { guest_name: 'Cy', guest_email: 'cy@example.com' }, { id: (await sql`SELECT id FROM public.memberships WHERE user_id = ${olga}`)[0].id, user: olga })
    await expect(note(olga, 'cy@example.com', '')).rejects.toThrow(/contact_notes_note/)
    await expect(note(olga, 'cy@example.com', 'x'.repeat(5001))).rejects.toThrow(/contact_notes_note/)
    await expect(sql`INSERT INTO public.contact_notes (business_id, guest_email, note) VALUES (${biz}, 'Cy@example.com', 'x')`).rejects.toThrow(/contact_notes_email/)
  })
})
