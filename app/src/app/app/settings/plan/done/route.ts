import { redirect } from 'next/navigation'
import { refreshLicenses } from '@/lib/billing/license'
import { KEEPS_FAILING, report } from '@/lib/report'
import { PLAN_PATH } from '@/lib/settings-paths'
import { isStripeConfigured } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'

/**
 * Where Stripe sends someone who has just paid for Pro or for seats (D-083, D-086). Records the purchase now
 * rather than waiting for the webhook, then opens the Plan page, so everything on it already knows. Someone who made
 * their account to buy Pro (D-190) hasn't seen their link yet, so they see that instead.
 */
export async function GET(request: Request) {
  const { business } = await requireWorkspace()
  try {
    if (isStripeConfigured) await refreshLicenses(business.id)
  } catch (error) {
    report('Could not check the purchase', error instanceof Error ? error.message : 'unknown error', KEEPS_FAILING)
  }
  const from = new URL(request.url).searchParams
  if (from.has('new')) redirect('/onboarding/ready?bought=1')
  redirect(`${PLAN_PATH}?bought=${from.has('team') ? 'team' : '1'}`)
}
