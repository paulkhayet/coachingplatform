import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ActivePage } from '@/lib/billing/server'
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

/** The coaches on each shared page in this business. */
export async function sharedHosts(businessId: string): Promise<Map<string, string[]>> {
  const supabase = await createClient()
  const { data } = await supabase.from('booking_page_hosts').select('booking_page_id, membership_id').eq('business_id', businessId).returns<{ booking_page_id: string; membership_id: string }[]>()
  const map = new Map<string, string[]>()
  for (const r of data ?? []) map.set(r.booking_page_id, [...(map.get(r.booking_page_id) ?? []), r.membership_id])
  return map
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
