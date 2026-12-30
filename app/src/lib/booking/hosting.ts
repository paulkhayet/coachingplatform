import type { BookingPage, WeeklyWindow } from '@/db/schema'
import { pageSlugify } from './schemas'

// Who an event type's bookings go to when several people host it (D-150). Each booking is with a team: everyone who's always
// there, and one person from each pool of people taking turns. Whoever's free from a group is one pool and nobody else.
// Pure, so it can be tested.

/** The most people in one booking: every one of their calendars is checked for each guest who looks. */
export const MAX_TOGETHER = 10
/** The most people who can be always there or take turns, on an event type several host together. */
export const MAX_IN_TEAMS = 20
export const MAX_POOLS = 3

export type Priority = -1 | 0 | 1
export type LocationType = BookingPage['locationType']
export interface Place { locationType: LocationType; locationDetail: string | null }

/** One host of an event type, and what they have of their own there. */
export interface PageHost {
  id: string
  /** Null when they're always there. Only counts where several people host together. */
  pool: number | null
  priority: number
  /** Null uses the event type's hours. */
  hours: WeeklyWindow[] | null
  /** Null meets guests where the event type says. */
  locationType: LocationType | null
  locationDetail: string | null
}

/** Who hosts an event type or a client link: one person, or a group who take turns or all come. */
export interface ChosenHosts {
  id: string | null
  people: (Pick<PageHost, 'id'> & Partial<PageHost>)[]
  everyone: boolean
  guestPicks: boolean
}
export const justOne = (id: string): ChosenHosts => ({ id, people: [], everyone: false, guestPicks: false })

type Hosted = Pick<BookingPage, 'hostMembershipId' | 'needsEveryone'>

/** Who's in every booking, and the pools the rest come from. */
export function splitHosts<H extends Pick<PageHost, 'id' | 'pool'>>(page: Hosted, hosts: H[]): { always: H[]; pools: H[][] } {
  if (page.hostMembershipId) return { always: hosts, pools: [] }
  if (!page.needsEveryone) return { always: [], pools: hosts.length ? [hosts] : [] }
  const pools = [...new Set(hosts.map((h) => h.pool))].filter((p) => p !== null).sort((a, b) => a - b)
  return { always: hosts.filter((h) => h.pool === null), pools: pools.map((p) => hosts.filter((h) => h.pool === p)) }
}

/** Every team a booking could be with. */
export function teamsOf(page: Hosted, hosts: Pick<PageHost, 'id' | 'pool'>[]): string[][] {
  const { always, pools } = splitHosts(page, hosts)
  if (!always.length && !pools.length) return []
  return pools.reduce<string[][]>((teams, pool) => teams.flatMap((team) => pool.map((h) => [...team, h.id])), [always.map((h) => h.id)])
}

/**
 * D-061: the order to offer a shared page's call to its free coaches: fewest live calls from that page
 * first (`load`), ties broken at random so nobody is always first.
 */
export function fairestFirst(hosts: string[], load: Map<string, number>, random = Math.random): string[] {
  return hosts
    .map((h) => ({ h, n: load.get(h) ?? 0, r: random() }))
    .sort((a, b) => a.n - b.n || a.r - b.r)
    .map((x) => x.h)
}

/**
 * The order to ask teams in: whoever has the highest priority first, and between equals whoever has the fewest bookings
 * (D-061). With several pools, that's the first choice from each, then the next best.
 */
export function bestFirst(teams: string[][], page: Hosted, hosts: PageHost[], load: Map<string, number>, random = Math.random): string[][] {
  if (teams.length < 2) return teams
  const asked = new Set(teams.flat())
  const rank = new Map<string, number>()
  for (const pool of splitHosts(page, hosts.filter((h) => asked.has(h.id))).pools) {
    const priority = new Map(pool.map((h) => [h.id, h.priority]))
    fairestFirst(pool.map((h) => h.id), load, random).sort((a, b) => priority.get(b)! - priority.get(a)!).forEach((id, i) => rank.set(id, i))
  }
  const score = (team: string[]) => team.reduce((sum, id) => sum + (rank.get(id) ?? 0), 0)
  return teams.map((team) => ({ team, n: score(team) })).sort((a, b) => a.n - b.n).map((t) => t.team)
}

/** Where a booking with this host is. People hosting together are in one place, so there it's always the event type's. */
export const placeOf = (page: Place & Pick<BookingPage, 'needsEveryone'>, host?: Partial<Pick<PageHost, 'locationType' | 'locationDetail'>>): Place =>
  host?.locationType && !page.needsEveryone
    ? { locationType: host.locationType, locationDetail: host.locationDetail ?? null }
    : { locationType: page.locationType, locationDetail: page.locationDetail }

/** Guests give their number when whoever they meet might call them. */
export const mayCall = (page: Parameters<typeof placeOf>[0], hosts: PageHost[]) => (hosts.length ? hosts.some((h) => placeOf(page, h).locationType === 'phone') : page.locationType === 'phone')

/** "Maria", "Maria and Ana", "Maria and someone else from Acme", "someone from Acme": who guests will meet, before they book. */
export function whoHosts({ always, pools }: { always: string[]; pools: number }, business: string) {
  const list = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names)
  if (!pools) return list(always)
  if (!always.length) return pools === 1 ? `someone from ${business}` : `${pools} people from ${business}`
  return list([...always, pools === 1 ? `someone else from ${business}` : `${pools} others from ${business}`])
}

// ── Guests choosing a person ─────────────────────────────────────────────────────────────────────────
// The person is in the link, like ?with=ana-lopez, so a host can send their own. It says who by name, never by their ID.

export interface Person { id: string; name: string }

const tail = (id: string) => id.replaceAll('-', '').slice(0, 6)
const nameKey = (p: Person) => pageSlugify(p.name)

/** What stands for someone in a link: their name, and part of their ID if anyone else there has the same one. */
export function personKey(person: Person, people: Person[]) {
  const name = nameKey(person)
  return name && people.every((p) => p.id === person.id || nameKey(p) !== name) ? name : `${name || 'host'}-${tail(person.id)}`
}

/** Who a link means, or undefined when it's nobody here, or could be more than one of them. */
export function personFrom<P extends Person>(key: string | undefined, people: P[]): P | undefined {
  if (!key) return undefined
  const exact = people.find((p) => `${nameKey(p) || 'host'}-${tail(p.id)}` === key)
  const named = people.filter((p) => nameKey(p) === key)
  return exact ?? (named.length === 1 ? named[0] : undefined)
}
