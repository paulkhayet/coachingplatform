import 'server-only'
import { bookableTypes } from '@/app/app/bookings/new/options'
import type { MemberRole } from '@/db/schema'

/**
 * Event types whose client links someone can make and change (D-137): the ones they can book a guest into. When people
 * take one in turn, that's only an owner or administrator, because anyone else can only give out their own time (D-106).
 */
export async function clientLinkTypes(businessId: string, me: { id: string; role: MemberRole }) {
  return (await bookableTypes(businessId, me, { off: true })).filter((t) => !t.host)
}

/** A link books one guest at a time, on an event type that's on. */
export const canBeLinked = (t: { active: boolean; group: boolean }) => t.active && !t.group
