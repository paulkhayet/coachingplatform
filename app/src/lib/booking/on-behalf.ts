import type { MemberRole } from '@/db/schema'
import { canAssignHosts } from '@/lib/roles'

/**
 * Whether someone on the host's side can book a guest into an event type (D-106), and who takes it. Null when they
 * can't. `choose` is who an owner or administrator can pick from when people take it in turn, and is empty when
 * there's nothing to pick. `host` is who has to take it: someone who isn't in charge can only give out their own time.
 */
export function bookingOnBehalf<P extends { id: string }>(page: { host_membership_id: string | null; needs_everyone: boolean }, sharedWith: string[], people: P[], me: { id: string; role: MemberRole }): { choose: P[]; host?: string } | null {
  const hosts = page.host_membership_id ? [page.host_membership_id] : sharedWith
  const inCharge = canAssignHosts(me.role)
  if (!inCharge && !hosts.includes(me.id)) return null
  if (page.host_membership_id || page.needs_everyone) return { choose: [] }
  if (!inCharge) return { choose: [], host: me.id }
  const choose = people.filter((p) => hosts.includes(p.id))
  return { choose: choose.length > 1 ? choose : [] }
}
