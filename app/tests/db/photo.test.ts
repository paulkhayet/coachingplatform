import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { afterConfirmed } from '@/lib/booking/server'
import { GET } from '@/app/api/photo/[id]/route'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Whose picture heads an email, and the address it's at (D-142). That a visitor can only open a personal account's
// current photo is storage's own rule, tested in rls.test.ts.

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { sendEmail: vi.fn(async (..._args: unknown[]) => true), files: new Map<string, Buffer>(), asked: [] as string[] }
})
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ storage: { from: (bucket: string) => ({
    download: async (path: string) => {
      outside.asked.push(`${bucket}/${path}`)
      const file = outside.files.get(path)
      return file ? { data: new Blob([new Uint8Array(file)]), error: null } : { data: null, error: new Error('not found') }
    },
  }) } }),
}))

describe.skipIf(!DB_URL)('photos in emails', () => {
  let sql: postgres.Sql
  let ana: string, home: string, studio: string, photo: string
  const get = (id: string) => GET(new Request('https://example.com'), { params: Promise.resolve({ id }) })
  /** Books something with an account, and gives back what the guest is sent. */
  const confirmation = async (account: string) => {
    const [host] = await sql`SELECT id FROM public.memberships WHERE business_id = ${account} AND user_id = ${ana}`
    const [{ id }] = await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type, status)
      VALUES (${account}, ${host.id}, ${ana}, 'Chat', '2031-06-04T10:00:00Z', '2031-06-04T10:30:00Z', 'Gus', 'gus@example.com', 'UTC', 'phone', 'confirmed') RETURNING id`
    await afterConfirmed(id)
    const email = outside.sendEmail.mock.calls.findLast((call) => call[0] === 'gus@example.com')?.[1] as EmailMessage
    await sql`DELETE FROM public.bookings WHERE id = ${id}`
    return email.html
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    ana = await createUser(sql, 'ana@example.com', 'Ana Lima')
    home = await as(sql, ana, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Ana Lima', 'ana-lima', 'UTC') AS id`)[0].id)
    studio = await as(sql, ana, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Lima Studio', 'lima-studio', 'UTC') AS id`)[0].id)
    photo = `${ana}/1a2b3c4d-0000-4000-8000-000000000000.png`
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    outside.sendEmail.mockClear()
    outside.asked.length = 0
    outside.files.clear()
    outside.files.set(photo, PNG)
    await sql`UPDATE public.profiles SET avatar_path = ${photo} WHERE id = ${ana}`
    // Both have a logo. The personal account's is left from when it was a business.
    await sql`UPDATE public.businesses SET logo_path = id || '/logo.png'`
  })

  it('shows a personal account’s photo beside its name, never an old logo', async () => {
    const html = await confirmation(home)
    expect(html).toContain(`/api/photo/${home}?v=1a2b3c4d"`)
    expect(html).toContain('>Ana Lima</td>')
    expect(html).not.toContain('business-logos')
  })

  it('shows just the name without a photo', async () => {
    await sql`UPDATE public.profiles SET avatar_path = NULL WHERE id = ${ana}`
    const html = await confirmation(home)
    expect(html).not.toContain('<img')
    expect(html).toContain('>Ana Lima</p>')
  })

  it('still shows a business its logo, never a person’s photo', async () => {
    const html = await confirmation(studio)
    expect(html).toContain(`business-logos/${studio}/logo.png`)
    expect(html).not.toContain('/api/photo/')
  })

  it('answers with the photo as it is now', async () => {
    const res = await get(home)
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'image/png', 'public, max-age=300, s-maxage=300'])
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true)
    expect(outside.asked).toEqual([`profile-photos/${photo}`])
    const next = `${ana}/9f9f9f9f-0000-4000-8000-000000000000.png`
    outside.files.set(next, PNG)
    await sql`UPDATE public.profiles SET avatar_path = ${next} WHERE id = ${ana}`
    expect((await get(home)).status).toBe(200)
    expect(outside.asked.at(-1)).toBe(`profile-photos/${next}`)
  })

  it('has nothing for a business, a stranger’s guess, no photo, or a file that isn’t a picture', async () => {
    for (const id of [studio, ana, '00000000-0000-4000-8000-000000000000', 'nonsense', `${home}'`]) expect((await get(id)).status).toBe(404)
    expect(outside.asked).toEqual([])
    outside.files.set(photo, Buffer.from('<script>alert(1)</script>'))
    expect((await get(home)).status).toBe(404)
    outside.files.clear()
    expect((await get(home)).status).toBe(404)
    await sql`UPDATE public.profiles SET avatar_path = NULL WHERE id = ${ana}`
    expect((await get(home)).status).toBe(404)
  })
})
