import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ActivePage } from '@/lib/billing/server'
import { splitHosts, type PageHost } from '@/lib/booking/hosting'
import { canAssignHosts } from '@/lib/roles'
import type { Workspace } from '@/lib/workspace'
import { DEFAULT_WEEKLY_HOURS, parseWeeklyHours } from '@/lib/slots'

export interface CoachOption {
  id: string
  name: string
}

/** Active members of the business who take calls, with names, for choosing who hosts a page (D-061). */
export async function coachOptions(businessId: string): Promise<CoachOption[]> {
  const supabase = await createClient()
  const { data: rows } = await supabase.from('memberships').select('id, user_id').eq('business_id', businessId).eq('status', 'active').eq('coaches', true).order('created_at').returns<{ id: string; user_id: string }[]>()
  const ids = (rows ?? []).map((r) => r.user_id)
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids).returns<{ id: string; full_name: string | null; email: string | null }[]>() : { data: [] }
  const byId = new Map((people ?? []).map((p) => [p.id, p.full_name ?? p.email ?? 'Unnamed']))
  return (rows ?? []).map((r) => ({ id: r.id, name: byId.get(r.user_id) ?? 'Unnamed' }))
}

type HostRow = { booking_page_id: string; membership_id: string; pool: number | null; priority: number; hours: unknown; location_type: PageHost['locationType']; location_detail: string | null }

/** Who shares each event type in this business, with what they have of their own there (D-150). */
export async function hostSettings(businessId: string): Promise<Map<string, PageHost[]>> {
  const supabase = await createClient()
  const { data } = await supabase.from('booking_page_hosts').select('booking_page_id, membership_id, pool, priority, hours, location_type, location_detail').eq('business_id', businessId).returns<HostRow[]>()
  const map = new Map<string, PageHost[]>()
  for (const r of data ?? []) {
    const host = { id: r.membership_id, pool: r.pool, priority: r.priority, hours: r.hours === null ? null : parseWeeklyHours(r.hours), locationType: r.location_type, locationDetail: r.location_detail }
    map.set(r.booking_page_id, [...(map.get(r.booking_page_id) ?? []), host])
  }
  return map
}

/** Just who they are. */
export const sharedHosts = async (businessId: string) => new Map([...await hostSettings(businessId)].map(([page, hosts]) => [page, hosts.map((h) => h.id)]))

/** Who hosts an event type or a client link, in a few words. */
export async function hostLabels(businessId: string, membershipId: string) {
  const [coaches, shared] = await Promise.all([coachOptions(businessId), hostSettings(businessId)])
  const nameOf = new Map(coaches.map((c) => [c.id, c.name]))
  return (p: { id: string; hostId: string | null; together: boolean }) => {
    if (p.hostId) return p.hostId === membershipId ? 'You' : nameOf.get(p.hostId) ?? 'Former member'
    const hosts = shared.get(p.id) ?? []
    if (hosts.length === 0) return 'Nobody chosen'
    if (hosts.length === 1) return hosts[0].id === membershipId ? 'You' : nameOf.get(hosts[0].id) ?? '1 selected person'
    if (!p.together) return `Any of ${hosts.length} people`
    const { always, pools } = splitHosts({ hostMembershipId: null, needsEveryone: true }, hosts)
    const size = always.length + pools.length
    return `${size === hosts.length ? size : `${size} of ${hosts.length}`} people together`
  }
}

/**
 * On Free (D-130): the one event type that goes off when another goes on. Null when it isn't that simple, because
 * several are on or it isn't theirs to change.
 */
export function swapsWith(inTheWay: ActivePage[] | null, membership: Workspace['membership']): ActivePage | null {
  if (inTheWay?.length !== 1) return null
  return canAssignHosts(membership.role) || inTheWay[0].hostMembershipId === membership.id ? inTheWay[0] : null
}

/** The signed-in person's usual hours for this business: where an event type's own hours start from (D-103). */
export async function usualHours(userId: string, membershipId: string) {
  const supabase = await createClient()
  const [{ data: mine }, { data: offer }] = await Promise.all([
    supabase.from('availability_schedules').select('weekly_hours').eq('user_id', userId).maybeSingle<{ weekly_hours: unknown }>(),
    supabase.from('membership_availability').select('offered_hours').eq('membership_id', membershipId).maybeSingle<{ offered_hours: unknown }>(),
  ])
  return parseWeeklyHours(offer?.offered_hours ?? mine?.weekly_hours ?? DEFAULT_WEEKLY_HOURS)
}
