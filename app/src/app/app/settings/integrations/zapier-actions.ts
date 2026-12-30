'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { deleteKey, makeKey, zapierFor } from '@/lib/api/keys'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { allow } from '@/lib/rate-limit'
import { canConnectSoftware } from '@/lib/roles'
import { INTEGRATIONS_PATH } from '@/lib/settings-paths'
import { requireWorkspace } from '@/lib/workspace'

// Zapier's keys (D-176). Only the server can read or write them, so each of these checks who's asking first.

/** Makes a key and gives it back, this once. */
export async function makeZapierKey(): Promise<{ key: string } | { message: string }> {
  const { user, business, membership } = await requireWorkspace()
  if (!canConnectSoftware(membership.role)) return { message: 'Only an owner or administrator can connect Zapier.' }
  if (!zapierFor(user.email)) return { message: 'Zapier isn’t available yet.' }
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.webhooks) return { message: upgradeMessage('zapier', personal) }
  if (!(await allow('keysPerPerson', user.id))) return { message: 'That’s a lot of keys in a short time. Please try again in an hour.' }
  const key = await makeKey(business.id, user.id)
  if (key === 'full') return { message: 'You have as many keys as an account can have. Delete one you don’t use.' }
  revalidatePath(INTEGRATIONS_PATH)
  return { key }
}

export async function deleteZapierKey(id: string): Promise<void> {
  const { business, membership } = await requireWorkspace()
  if (canConnectSoftware(membership.role) && z.uuid().safeParse(id).success) await deleteKey(business.id, id)
  revalidatePath(INTEGRATIONS_PATH)
}
