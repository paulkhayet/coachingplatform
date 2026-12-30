import { describe, expect, it } from 'vitest'
import { bestFirst, personFrom, personKey, placeOf, splitHosts, teamsOf, whoHosts, type PageHost } from './hosting'

const host = (id: string, over: Partial<PageHost> = {}): PageHost => ({ id, pool: null, priority: 0, hours: null, locationType: null, locationDetail: null, ...over })
const one = { hostMembershipId: 'a', needsEveryone: false }
const shared = { hostMembershipId: null, needsEveryone: false }
const together = { hostMembershipId: null, needsEveryone: true }

describe('who a booking can be with (D-150)', () => {
  it('is one person, any one of a group, or all of them', () => {
    expect(teamsOf(one, [host('a')])).toEqual([['a']])
    expect(teamsOf(shared, [host('a'), host('b')])).toEqual([['a'], ['b']])
    expect(teamsOf(together, [host('a'), host('b')])).toEqual([['a', 'b']])
    expect(teamsOf(shared, [])).toEqual([])
    expect(teamsOf(together, [])).toEqual([])
  })
  it('is whoever is always there, and one from each pool', () => {
    const hosts = [host('manager'), host('x', { pool: 1 }), host('y', { pool: 1 }), host('p', { pool: 3 }), host('q', { pool: 3 })]
    expect(teamsOf(together, hosts)).toEqual([['manager', 'x', 'p'], ['manager', 'x', 'q'], ['manager', 'y', 'p'], ['manager', 'y', 'q']])
    expect(teamsOf(together, hosts.slice(1))).toHaveLength(4)
    expect(splitHosts(together, hosts).pools.map((p) => p.map((h) => h.id))).toEqual([['x', 'y'], ['p', 'q']])
  })
  it('ignores pools where only one of the group is needed', () => {
    expect(teamsOf(shared, [host('a', { pool: 1 }), host('b', { pool: 2 }), host('c')])).toEqual([['a'], ['b'], ['c']])
  })
})

describe('who is asked first (D-150)', () => {
  const load = new Map([['a', 0], ['b', 5], ['c', 2]])
  const order = (page: typeof shared, hosts: PageHost[], teams = teamsOf(page, hosts)) => bestFirst(teams, page, hosts, load, () => 0.5)
  it('goes by priority, and shares evenly between equals', () => {
    expect(order(shared, [host('a'), host('b'), host('c')])).toEqual([['a'], ['c'], ['b']])
    expect(order(shared, [host('a', { priority: -1 }), host('b', { priority: 1 }), host('c')])).toEqual([['b'], ['c'], ['a']])
    expect(order(shared, [host('a'), host('b', { priority: 1 }), host('c', { priority: 1 })])).toEqual([['c'], ['b'], ['a']])
  })
  it('only counts those who are free', () => {
    const hosts = [host('a', { priority: 1 }), host('b'), host('c')]
    expect(order(shared, hosts, [['b'], ['c']])).toEqual([['c'], ['b']])
  })
  it('takes the first choice from each pool, then the next best', () => {
    const hosts = [host('m'), host('a', { pool: 1 }), host('b', { pool: 1 }), host('c', { pool: 2, priority: -1 }), host('d', { pool: 2 })]
    const teams = order(together, hosts)
    expect(teams[0]).toEqual(['m', 'a', 'd'])
    expect(teams.at(-1)).toEqual(['m', 'b', 'c'])
  })
})

describe('where they meet (D-150)', () => {
  const page = { locationType: 'in_person' as const, locationDetail: '1 High Street', needsEveryone: false }
  it('is the host’s own place if they have one, and the event type’s otherwise', () => {
    expect(placeOf(page, host('a'))).toEqual({ locationType: 'in_person', locationDetail: '1 High Street' })
    expect(placeOf(page)).toEqual({ locationType: 'in_person', locationDetail: '1 High Street' })
    // Never the event type's address with someone's own kind of place.
    expect(placeOf(page, host('a', { locationType: 'phone' }))).toEqual({ locationType: 'phone', locationDetail: null })
  })
  it('is one place when several people host together', () => {
    expect(placeOf({ ...page, needsEveryone: true }, host('a', { locationType: 'phone' }))).toMatchObject({ locationType: 'in_person' })
  })
})

describe('what guests are told before they book', () => {
  it('names who’s always there, and counts the rest', () => {
    expect(whoHosts({ always: ['Maria', 'Ben'], pools: 0 }, 'Acme')).toBe('Maria and Ben')
    expect(whoHosts({ always: ['Maria'], pools: 1 }, 'Acme')).toBe('Maria and someone else from Acme')
    expect(whoHosts({ always: ['Maria', 'Ben'], pools: 2 }, 'Acme')).toBe('Maria, Ben, and 2 others from Acme')
    expect(whoHosts({ always: [], pools: 1 }, 'Acme')).toBe('someone from Acme')
    expect(whoHosts({ always: [], pools: 3 }, 'Acme')).toBe('3 people from Acme')
  })
})

describe('someone’s own link (D-150)', () => {
  const ana = { id: 'aaaa1111-0000-4000-8000-000000000001', name: 'Ana López' }
  const ben = { id: 'bbbb2222-0000-4000-8000-000000000002', name: 'Ben' }
  const other = { id: 'cccc3333-0000-4000-8000-000000000003', name: 'ana lopez' }
  const wang = { id: 'dddd4444-0000-4000-8000-000000000004', name: '王芳' }
  it('says who by name', () => {
    expect(personKey(ana, [ana, ben])).toBe('ana-lopez')
    expect(personFrom('ana-lopez', [ana, ben])).toBe(ana)
    expect(personFrom('ben', [ana, ben])).toBe(ben)
    expect(personFrom('zed', [ana, ben])).toBeUndefined()
    expect(personFrom(undefined, [ana, ben])).toBeUndefined()
  })
  it('tells two people with one name apart, and copes with names that can’t be in a link', () => {
    const all = [ana, ben, other, wang]
    const keys = all.map((p) => personKey(p, all))
    expect(new Set(keys).size).toBe(4)
    expect(keys[2]).toBe('ana-lopez-cccc33')
    expect(keys[3]).toBe('host-dddd44')
    all.forEach((p, i) => expect(personFrom(keys[i], all)).toBe(p))
    // Either of them could be meant, so it's nobody.
    expect(personFrom('ana-lopez', all)).toBeUndefined()
    // A link made while there were two still works once there's one, and the other way round it asks.
    expect(personFrom('ana-lopez-cccc33', [other, ben])).toBe(other)
  })
})
