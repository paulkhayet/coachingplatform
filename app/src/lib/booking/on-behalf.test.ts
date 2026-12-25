import { describe, expect, it } from 'vitest'
import { bookingOnBehalf } from './on-behalf'

describe('who can book for a guest (D-106)', () => {
  const people = [{ id: 'ann' }, { id: 'ben' }, { id: 'cat' }]
  const own = { host_membership_id: 'ann', needs_everyone: false }
  const inTurn = { host_membership_id: null, needs_everyone: false }
  const together = { host_membership_id: null, needs_everyone: true }

  it('lets a member book only what they host, and only their own time', () => {
    const ann = { id: 'ann', role: 'coach' as const }
    expect(bookingOnBehalf(own, [], people, ann)).toEqual({ choose: [] })
    expect(bookingOnBehalf({ ...own, host_membership_id: 'ben' }, [], people, ann)).toBeNull()
    expect(bookingOnBehalf(inTurn, ['ann', 'ben'], people, ann)).toEqual({ choose: [], host: 'ann' })
    expect(bookingOnBehalf(inTurn, ['ben', 'cat'], people, ann)).toBeNull()
    expect(bookingOnBehalf(together, ['ann', 'ben'], people, ann)).toEqual({ choose: [] })
  })

  it('lets owners and administrators book anything, and choose who takes it', () => {
    for (const role of ['owner', 'admin'] as const) {
      const dot = { id: 'dot', role }
      expect(bookingOnBehalf(own, [], people, dot)).toEqual({ choose: [] })
      expect(bookingOnBehalf(inTurn, ['ann', 'cat'], people, dot)).toEqual({ choose: [{ id: 'ann' }, { id: 'cat' }] })
      // Someone who left isn't in `people`, which leaves nobody to choose between.
      expect(bookingOnBehalf(inTurn, ['ann', 'gone'], people, dot)).toEqual({ choose: [] })
      expect(bookingOnBehalf(together, ['ann', 'ben'], people, dot)).toEqual({ choose: [] })
    }
  })
})
