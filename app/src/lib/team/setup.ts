import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { availabilitySchedules, membershipAvailability, memberships } from '@/db/schema'
import { isGoogleCalendarConfigured } from '@/lib/google/server'

export type ToDo = 'hours' | 'calendar' | 'reconnect'

/** What's left, in the words of the Team page. */
export const TO_DO: Record<ToDo, string> = {
  hours: 'set their hours',
  calendar: 'connect a calendar',
  reconnect: 'reconnect their calendar',
}

/**
 * What each person who takes calls still has to set up, by membership (D-153). People with nothing left aren't in it.
 * Their hours and calendars are private to them, so this only says whether they're there. For owners and administrators:
 * the page checks who's asking.
 */
export async function setupLeft(businessId: string, calendars = isGoogleCalendarConfigured): Promise<Map<string, ToDo[]>> {
  const rows = await adminDb().select({ id: memberships.id, hours: availabilitySchedules.userId, ownHours: membershipAvailability.offeredHours, calendar: sql<string | null>`(select case when bool_and(a.status = 'active') then 'active' when count(*) > 0 then 'needs_reconnect' end from public.calendar_accounts a where a.user_id = ${memberships.userId})` }).from(memberships)
    .leftJoin(availabilitySchedules, eq(availabilitySchedules.userId, memberships.userId))
    .leftJoin(membershipAvailability, eq(membershipAvailability.membershipId, memberships.id))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.status, 'active'), eq(memberships.coaches, true)))
  return new Map(rows.flatMap((r) => {
    const left: ToDo[] = []
    if (!r.hours && !r.ownHours) left.push('hours')
    if (calendars && r.calendar !== 'active') left.push(r.calendar ? 'reconnect' : 'calendar')
    return left.length ? [[r.id, left] as const] : []
  }))
}
