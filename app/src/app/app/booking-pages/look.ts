import 'server-only'
import { workspacePlan } from '@/lib/billing/server'
import type { SenderLook } from '@/lib/booking/reminder-sample'
import { brandColorOf } from '@/lib/booking/server'
import { businessLogoUrl } from '@/lib/business-logo'
import type { Workspace } from '@/lib/workspace'

/** How this business's emails to guests look right now, for the reminder preview and its test (D-141). */
export async function senderLook(business: Workspace['business']): Promise<SenderLook> {
  const [color, { limits }] = await Promise.all([brandColorOf(business.id), workspacePlan(business.id)])
  return { businessName: business.name, logoUrl: businessLogoUrl(business.logo_path), color, hideBranding: limits.hideBranding, timeZone: business.timezone }
}
