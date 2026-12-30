import { beforeEach, describe, expect, it, vi } from 'vitest'

const at = vi.hoisted(() => ({ user: null as { id: string } | null, allowed: true, looked: [] as string[], counted: [] as string[] }))
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7' }) }))
vi.mock('@/lib/workspace', () => ({ BUSINESS_COOKIE: 'b', getUser: async () => at.user }))
vi.mock('@/lib/booking/link-check', () => ({ linkProblem: async (slug: string) => { at.looked.push(slug); return slug === 'taken' ? 'That link is already taken. Try another.' : null } }))
vi.mock('@/lib/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/rate-limit')>()), allow: async (limit: string, who: string) => { at.counted.push(`${limit} ${who}`); return at.allowed } }))
for (const other of ['@/lib/booking/server', '@/lib/google/server', '@/lib/company/visits', '@/lib/supabase/server', '@/lib/report']) vi.doMock(other, () => ({}))

const { checkLink } = await import('./actions')

describe('checking a link before signing up (D-183)', () => {
  beforeEach(() => Object.assign(at, { user: null, allowed: true, looked: [], counted: [] }))

  it('tells anyone whether it’s free, and counts how often they ask', async () => {
    expect(await checkLink('alex-morgan')).toBeNull()
    expect(await checkLink('taken')).toMatch(/already taken/)
    expect(at.counted).toEqual(['linksPerAddress 203.0.113.7', 'linksPerAddress 203.0.113.7'])
  })

  it('never calls a link free without looking', async () => {
    at.allowed = false
    expect(await checkLink('taken')).toBeUndefined()
    expect(at.looked).toEqual([])
  })

  it('has no limit for people setting up their account', async () => {
    Object.assign(at, { user: { id: 'u1' }, allowed: false })
    expect(await checkLink('taken')).toMatch(/already taken/)
    expect(at.counted).toEqual([])
  })
})
