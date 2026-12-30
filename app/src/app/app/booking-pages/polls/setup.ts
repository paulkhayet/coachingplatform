import 'server-only'
import { workspacePlan } from '@/lib/billing/server'
import { meetForHost } from '@/lib/google/server'
import { canAssignHosts } from '@/lib/roles'
import type { Workspace } from '@/lib/workspace'
import { zoomForHost } from '@/lib/zoom/server'
import { coachOptions } from '../hosts'
import { myZone } from '../one-off/zone'

/** What a poll's form needs to know about whoever fills it in. */
export async function pollSetup({ user, business, membership }: Workspace) {
  const [hosts, zone, meet, zoom, { limits }] = await Promise.all([
    business.kind !== 'personal' && canAssignHosts(membership.role) ? coachOptions(business.id) : [],
    myZone(user.id, business.timezone), meetForHost(user), zoomForHost(user), workspacePlan(business.id),
  ])
  return { hosts, zone, meetConnected: meet.connected, offered: { zoom: zoom.available && limits.zoom, meet: meet.available } }
}
