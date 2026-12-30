import 'server-only'
import { z } from 'zod'
import { webhookById, type Webhook } from '@/lib/webhooks/server'
import { canConnectSoftware } from '@/lib/roles'
import { requireWorkspace, type Workspace } from '@/lib/workspace'

/** The signed-in person, if they can connect this account's software. */
export async function connector(): Promise<Workspace | null> {
  const workspace = await requireWorkspace()
  return canConnectSoftware(workspace.membership.role) ? workspace : null
}

/** One of this account's webhooks, if the signed-in person can change it. */
export async function myWebhook(id: string): Promise<(Workspace & { hook: Webhook }) | null> {
  const workspace = await connector()
  const hook = workspace && z.uuid().safeParse(id).success ? await webhookById(id) : null
  return workspace && hook?.businessId === workspace.business.id ? { ...workspace, hook } : null
}
