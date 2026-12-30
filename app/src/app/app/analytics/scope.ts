import 'server-only'
import { workspacePlan } from '@/lib/billing/server'
import { periodFor, rangeFrom, whoseBookings } from '@/lib/booking/analytics-view'
import { canAssignHosts } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { coachOptions, sharedHosts } from '../booking-pages/hosts'
import { groupsOf } from '../team/groups/data'

export type AnalyticsQuery = { range?: string; person?: string; type?: string; group?: string }

/**
 * What the signed-in person may see on Analytics, and what they asked for within that (D-145, D-146). `allowed` is
 * null when the plan doesn't have it. The page and its download both go through here.
 */
export async function analyticsScope(asked: AnalyticsQuery) {
  const { business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const { limits } = await workspacePlan(business.id)
  if (!limits.analytics) return { business, membership, personal, allowed: null }

  // Owners and administrators see everyone, or one person at a time. Everyone else sees what they host.
  const seesAll = personal || canAssignHosts(membership.role)
  const supabase = await createClient()
  const [people, { data: pages }, shared, groups] = await Promise.all([
    !personal && seesAll ? coachOptions(business.id) : [],
    supabase.from('booking_pages').select('id, title, host_membership_id, group_id').eq('business_id', business.id).eq('for_client_link', false).order('title').returns<{ id: string; title: string; host_membership_id: string | null; group_id: string | null }[]>(),
    personal ? new Map<string, string[]>() : sharedHosts(business.id),
    !personal && seesAll ? groupsOf(business.id) : [],
  ])
  const person = whoseBookings({ personal, managesHosts: seesAll, membershipId: membership.id, asked: asked.person, people })
  const group = groups.find((g) => g.id === asked.group)
  const types = (pages ?? []).filter((p) => (!group || p.group_id === group.id) && (!person || p.host_membership_id === person || shared.get(p.id)?.includes(person))).map(({ id, title }) => ({ id, title }))
  const type = types.length > 1 ? types.find((t) => t.id === asked.type) : undefined
  const range = rangeFrom(asked.range)
  const timeZone = business.timezone
  return {
    business, membership, personal,
    allowed: {
      seesAll, people, types, type, range, groups, group,
      /** The one person they're looking at, when they could look at everyone. */
      chosen: people.find((p) => p.id === person),
      search: { businessId: business.id, person, type: type?.id ?? null, group: group?.id ?? null, period: periodFor(range, new Date(), timeZone), timeZone },
    },
  }
}
