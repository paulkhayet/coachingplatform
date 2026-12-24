import { redirect } from 'next/navigation'
import { refreshLicenses } from '@/lib/billing/license'
import { PLAN_PATH } from '@/lib/settings-paths'
import { isStripeConfigured } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'

/**
 * Where Stripe sends someone who has just bought Pro (D-083). Records the purchase now rather than waiting
 * for the webhook, then opens the Plan page, so everything on it already knows about Pro.
 */
export async function GET() {
  const { business } = await requireWorkspace()
  try {
    if (isStripeConfigured) await refreshLicenses(business.id)
  } catch (error) {
    console.error('Could not check the Pro purchase', error instanceof Error ? error.message : 'unknown error')
  }
  redirect(`${PLAN_PATH}?bought=1`)
}
