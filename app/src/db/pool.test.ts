import { describe, expect, it } from 'vitest'
import { poolOptions } from './pool'

const pooler = (port: number, rest = '/postgres') => `postgresql://postgres.ref:pa%3A6543word@aws-0-us-east-1.pooler.supabase.com:${port}${rest}`

describe('database connections (D-080)', () => {
  it('opens a few through the shared pooler, and lets go of them', () => {
    expect(poolOptions(pooler(6543))).toEqual({ prepare: false, max: 5, idle_timeout: 20 })
    expect(poolOptions(pooler(6543, '/postgres?sslmode=require')).max).toBe(5)
  })

  it('opens one anywhere else, where connections are scarce', () => {
    expect(poolOptions(pooler(5432))).toEqual({ prepare: false, max: 1 })
    expect(poolOptions('postgres://postgres@localhost:55432/sf_test').max).toBe(1)
  })
})
