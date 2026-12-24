import { describe, expect, it } from 'vitest'
import { canChangeBooking } from './roles'

describe('who can change a booking (D-082)', () => {
  const booking = { businessId: 'willow', hostUserId: 'dan' }
  const works = (role: 'owner' | 'admin' | 'coach', businessId = 'willow') => [{ businessId, role }]

  it('is its host, or an owner or administrator of its business', () => {
    expect(canChangeBooking({ id: 'dan' }, works('coach'), booking)).toBe(true)
    expect(canChangeBooking({ id: 'eleni' }, works('owner'), booking)).toBe(true)
    expect(canChangeBooking({ id: 'ada' }, works('admin'), booking)).toBe(true)
    expect(canChangeBooking({ id: 'cam' }, works('coach'), booking)).toBe(false)
  })

  it('isn’t someone who runs a different business, or a host who has left', () => {
    expect(canChangeBooking({ id: 'eleni' }, works('owner', 'other'), booking)).toBe(false)
    expect(canChangeBooking({ id: 'dan' }, works('owner', 'other'), booking)).toBe(false)
    expect(canChangeBooking({ id: 'dan' }, [], booking)).toBe(false)
  })
})
