import 'server-only'
import { workspacePlan } from '@/lib/billing/server'
import { periodFor, rangeFrom, whoseBookings } from '@/lib/booking/analytics-view'
import { canAssignHosts } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { typeAccess, type TypeRow } from '../booking-pages/access'
import { coachOptions, sharedHosts } from '../booking-pages/hosts'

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

  // Owners and administrators see everyone, or one person at a time. Everyone else sees what they host, and all of any
  // event type they've been let into, or that's in a group they run (D-156).
  const seesAll = personal || canAssignHosts(membership.role)
  const supabase = await createClient()
  const [people, { data: pages }, shared, access] = await Promise.all([
    !personal && seesAll ? coachOptions(business.id) : [],
    supabase.from('booking_pages').select('id, title, host_membership_id, group_id, template_id').eq('business_id', business.id).eq('for_client_link', false).order('title').returns<(TypeRow & { title: string })[]>(),
    personal ? new Map<string, string[]>() : sharedHosts(business.id),
    typeAccess({ business, membership }),
  ])
  const groups = seesAll ? access.groups : []
  const own = whoseBookings({ personal, managesHosts: seesAll, membershipId: membership.id, asked: asked.person, people })
  const group = groups.find((g) => g.id === asked.group)
  const types = (pages ?? []).filter((p) => (!group || p.group_id === group.id) && (!own || p.host_membership_id === own || shared.get(p.id)?.includes(own) || (!seesAll && access.sees(p)))).map((p) => ({ id: p.id, title: p.title, whole: !seesAll && access.sees(p) }))
  // With only one, there's nothing to choose, unless choosing it shows more than what they host themselves.
  const choosesType = types.length > 1 || types.some((t) => t.whole)
  const type = choosesType ? types.find((t) => t.id === asked.type) : undefined
  const person = type?.whole ? null : own
  const range = rangeFrom(asked.range)
  const timeZone = business.timezone
  return {
    business, membership, personal,
    allowed: {
      seesAll, people, types, choosesType, type, range, groups, group,
      /** The one person they're looking at, when they could look at everyone. */
      chosen: people.find((p) => p.id === person),
      search: { businessId: business.id, person, type: type?.id ?? null, group: group?.id ?? null, period: periodFor(range, new Date(), timeZone), timeZone },
    },
  }
}
