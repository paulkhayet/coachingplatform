import { describe, expect, it } from 'vitest'
import { authCallbackUrl, safeNext } from '@/lib/validation'
import { MAX_TEAM_SEATS } from './plans'
import { accountForPlan, accountToUpgrade, checkoutPath, planCosts, planIn, wantedPlan, type WantedPlan } from './wanted-plan'

const pro: WantedPlan = { plan: 'pro' }
const five: WantedPlan = { plan: 'team', size: 5 }

describe('the plan chosen on the home page (D-190)', () => {
  it('is Pro, or a team of a size we sell', () => {
    expect(wantedPlan({ plan: 'pro' })).toEqual(pro)
    expect(wantedPlan({ team: '5' })).toEqual(five)
    expect(wantedPlan({ team: '99999' })).toEqual({ plan: 'team', size: MAX_TEAM_SEATS })
    for (const asked of [{}, { plan: 'free' }, { plan: ['pro', 'pro'] }, { team: '' }, { team: ' ' }, { team: '0' }, { team: '-3' }, { team: '2.5' }, { team: 'five' }, { team: ['5', '6'] }, { team: null }]) expect(wantedPlan(asked), JSON.stringify(asked)).toBeNull()
  })

  it('is still there after signing up by email or with Google', () => {
    for (const wanted of [pro, five]) for (const via of [undefined, 'google'] as const) {
      const next = checkoutPath(wanted)
      expect(safeNext(next)).toBe(next)
      const back = new URL(authCallbackUrl('https://www.schedulefa.st', next, via)).searchParams.get('next')!
      expect(planIn(back)).toEqual(wanted)
    }
  })

  it('goes along to where the account is made', () => {
    for (const wanted of [pro, five]) {
      const asked = Object.fromEntries(new URL(accountForPlan(wanted), 'https://www.schedulefa.st').searchParams)
      expect(wantedPlan(asked)).toEqual(wanted)
      expect(asked).toHaveProperty(wanted.plan === 'pro' ? 'personal' : 'another', '1')
    }
  })

  it('isn’t looked for anywhere else', () => {
    for (const next of [undefined, '/app', '/checkout', '/onboarding?plan=pro', '/checkout/more?plan=pro', '/checkout?plan=free']) expect(planIn(next)).toBeNull()
  })

  it('says what it costs, as the pricing cards do', () => {
    expect(planCosts(pro)).toBe('Pro is $49, once.')
    expect(planCosts(five)).toBe('Team for 5 people is $145, once.')
    expect(planCosts({ plan: 'team', size: 1 })).toBe('Team for 1 person is $49, once.')
  })
})

describe('whose plan it is', () => {
  const mine = { businessId: 'mine', kind: 'personal' as const, role: 'owner' }
  const studio = { businessId: 'studio', kind: 'business' as const, role: 'owner' }
  const gym = { businessId: 'gym', kind: 'business' as const, role: 'owner' }
  const work = { businessId: 'work', kind: 'business' as const, role: 'admin' }

  it('is their own account for Pro, and a business for Team', () => {
    expect(accountToUpgrade(pro, [studio, mine], 'studio')).toBe(mine)
    expect(accountToUpgrade(five, [mine, studio], 'mine')).toBe(studio)
  })

  it('is the business they have open, when they own several', () => {
    expect(accountToUpgrade(five, [studio, gym], 'gym')).toBe(gym)
    expect(accountToUpgrade(five, [studio, gym])).toBe(studio)
  })

  it('is the one they have, when it’s the other kind', () => {
    expect(accountToUpgrade(five, [mine])).toBe(mine)
    expect(accountToUpgrade(pro, [studio])).toBe(studio)
  })

  it('is never somebody else’s', () => {
    expect(accountToUpgrade(five, [work], 'work')).toBeNull()
    expect(accountToUpgrade(pro, [work], 'work')).toBeNull()
    expect(accountToUpgrade(five, [work, mine], 'work')).toBe(mine)
    expect(accountToUpgrade(pro, [])).toBeNull()
  })
})
