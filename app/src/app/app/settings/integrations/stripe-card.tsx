import Link from 'next/link'
import { CreditCard, ExternalLink } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SubmitButton } from '@/components/submit-button'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { canManagePayments, canSeePayments } from '@/lib/roles'
import { paymentsStatus } from '@/lib/payments'
import { isStripeConfigured, stripeLivemode } from '@/lib/stripe/server'
import { PAYMENTS_PATH, refreshStripeAccount } from '@/lib/stripe/connect'
import { PLAN_PATH } from '@/lib/settings-paths'
import { connectStripe } from '../payments/actions'
import { Connection, Facts } from './connection'

const errors: Record<string, string> = {
  forbidden: 'Only the owner, or an administrator the owner has trusted with finances, can connect Stripe.',
  setup: 'Stripe isn’t set up on this server yet. Try again once it’s available.',
  stripe: 'We couldn’t reach Stripe. Try again in a moment.',
  workspace: 'You switched businesses. Open Stripe setup from the correct workspace.',
}

type Row = {
  stripe_account_id: string
  livemode: boolean
  details_submitted: boolean
  charges_enabled: boolean
  payouts_enabled: boolean
  disabled_reason: string | null
  requirements_due: number
  disconnected_at: string | null
}

const columns = 'stripe_account_id, livemode, details_submitted, charges_enabled, payouts_enabled, disabled_reason, requirements_due, disconnected_at'

export async function StripeCard({ returned, error }: { returned?: string; error?: string }) {
  const { business, membership } = await requireWorkspace()

  if (!canSeePayments(membership.role)) {
    return <Connection id="stripe-connect" icon={CreditCard} name="Stripe" description={`Owners and administrators manage payments for ${business.name}.`} />
  }

  const canManage = canManagePayments(membership)
  const supabase = await createClient()
  // An account connected in the other mode counts as not connected (D-122).
  const load = async () => (await supabase.from('stripe_accounts').select(columns).eq('business_id', business.id).eq('livemode', stripeLivemode).maybeSingle<Row>()).data
  let row = await load()
  // Coming back from Stripe: fetch the latest status now rather than waiting for the webhook.
  if (returned && row && canManage && isStripeConfigured) {
    try {
      await refreshStripeAccount(row.stripe_account_id)
      row = await load()
    } catch (e) {
      console.error('Refreshing the Stripe account failed', e)
    }
  }
  const status = paymentsStatus(row && { disconnectedAt: row.disconnected_at ? new Date(row.disconnected_at) : null, detailsSubmitted: row.details_submitted, chargesEnabled: row.charges_enabled })
  const plan = await workspacePlan(business.id)
  const dashboardUrl = row?.livemode ? 'https://dashboard.stripe.com/' : 'https://dashboard.stripe.com/test/dashboard'

  const off = status === 'not_connected' || status === 'disconnected'
  const locked = off && !plan.limits.paidCalls
  const description = locked ? 'Guests pay by card when they book. The money goes straight to your own Stripe account, and we take no cut.'
    : status === 'disconnected' ? `${business.name} disconnected its Stripe account, so paid bookings are off. Connect again to turn them back on.`
      : status === 'not_connected' ? `Connect a Stripe account so guests can pay ${business.name} for paid bookings.`
        : status === 'onboarding' ? 'Your Stripe account is created, but setup isn’t finished. Paid bookings turn on once it is.'
          : status === 'restricted' ? `Stripe hasn’t turned on payments yet${row?.requirements_due ? `: ${row.requirements_due} ${row.requirements_due === 1 ? 'item is' : 'items are'} still needed` : ', usually while it reviews your details'}.`
            : `Guests can pay ${business.name} through Stripe. Manage payouts, refunds and disputes in your Stripe Dashboard.`
  const badge: { tone: Tone; text: string } | null = locked || status === 'not_connected' ? null
    : status === 'disconnected' ? { tone: 'neutral', text: 'Disconnected' }
      : status === 'onboarding' ? { tone: 'warning', text: 'Finish setting up' }
        : status === 'restricted' ? { tone: 'warning', text: 'Needs more information' }
          : { tone: 'success', text: 'Ready to take payments' }
  const dashboard = <Button asChild variant="outline"><a href={dashboardUrl} target="_blank" rel="noreferrer">Open Stripe Dashboard <ExternalLink aria-hidden="true" /></a></Button>

  return (
    <Connection id="stripe-connect" icon={CreditCard} name="Stripe" status={badge} description={description}>
      {row && !row.livemode && <p className="text-muted-foreground text-sm">This is a Stripe test account, so no real money moves.</p>}
      {error && Object.hasOwn(errors, error) && <Alert variant="destructive"><AlertDescription>{errors[error]}</AlertDescription></Alert>}
      {!isStripeConfigured && <Alert variant="warning"><AlertDescription>Stripe isn’t set up on this server yet, so connecting is turned off.</AlertDescription></Alert>}

      {locked && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
          <p className="font-medium">Charging for bookings comes with {plan.personal ? PRO.name : TEAM.name}.</p>
          {membership.role === 'owner' ? <Button asChild variant="outline" size="sm"><Link href={PLAN_PATH}>{plan.personal ? 'See Pro' : 'See Team'}</Link></Button> : <p className="text-muted-foreground">Ask the business owner to upgrade.</p>}
        </div>
      )}
      {off && !locked && <>
        <Facts>{[
          `Guests pay ${business.name} directly. The money goes to your Stripe account, never through schedulefa.st.`,
          'schedulefa.st takes no cut. You pay Stripe’s standard processing fees.',
          'You handle payouts, refunds and disputes in your own Stripe Dashboard.',
          'Already use Stripe? Sign in with it during setup to reuse your details.',
        ]}</Facts>
        {canManage ? (
          <form action={connectStripe.bind(null, business.id)}>
            <SubmitButton pendingLabel="Opening Stripe…" disabled={!isStripeConfigured}>{status === 'disconnected' ? 'Reconnect Stripe' : 'Connect Stripe'}</SubmitButton>
          </form>
        ) : <p className="text-muted-foreground text-sm">Ask the owner to connect Stripe, or to trust you with finances.</p>}
      </>}
      {(status === 'onboarding' || status === 'restricted') && (
        <div className="flex flex-wrap gap-2">
          {canManage && <Button asChild><Link href={`${PAYMENTS_PATH}/onboarding`}>{status === 'onboarding' ? 'Continue setup' : 'Update details'}</Link></Button>}
          {dashboard}
        </div>
      )}
      {status === 'active' && row && <>
        {!row.payouts_enabled && <Alert variant="info"><AlertDescription>Payouts to your bank aren’t on yet. Stripe will ask for anything it still needs.</AlertDescription></Alert>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {dashboard}
          <span className="text-muted-foreground font-mono text-xs break-all">{row.stripe_account_id}</span>
        </div>
      </>}
    </Connection>
  )
}
