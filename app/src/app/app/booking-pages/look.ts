import 'server-only'
import { workspacePlan } from '@/lib/billing/server'
import type { SenderLook } from '@/lib/booking/reminder-sample'
import { brandColorOf } from '@/lib/booking/server'
import { senderMark } from '@/lib/sender-mark'
import type { Workspace } from '@/lib/workspace'

/** How this business's emails to guests look right now, for the reminder preview and its test (D-141). */
export async function senderLook({ business, user }: Pick<Workspace, 'business' | 'user'>): Promise<SenderLook> {
  const [color, { limits }] = await Promise.all([brandColorOf(business.id), workspacePlan(business.id)])
  return { businessName: business.name, ...senderMark({ ...business, logoPath: business.logo_path, photoPath: user.avatarPath }), color, hideBranding: limits.hideBranding, timeZone: business.timezone }
}
