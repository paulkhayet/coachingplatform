'use server'

import { notFound, redirect } from 'next/navigation'
import { ensureCustomer, ensureProPrice, workspacePlan } from '@/lib/billing/server'
import { LICENSE_METADATA_KIND, refreshLicenses } from '@/lib/billing/license'
import { siteUrl } from '@/lib/env'
import { canManageTeam } from '@/lib/roles'
import { PLAN_PATH } from '@/lib/settings-paths'
import { isStripeConfigured, stripe } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'

/** Buys Pro for a personal account (D-083): one card payment on Stripe Checkout. */
export async function buyPro(businessId: string) {
  const { business, user, membership } = await requireWorkspace()
  if (!canManageTeam(membership.role) || business.kind !== 'personal') notFound()
  if (business.id !== businessId) redirect(`${PLAN_PATH}?error=account`)
  if (!isStripeConfigured) redirect(`${PLAN_PATH}?error=unavailable`)

  let url: string | null = null
  try {
    // So nobody pays twice: pick up a payment that hasn't reached us yet, and close checkouts left open in
    // other tabs. If one of those is being paid right now, closing it fails and this stops here.
    const open = await refreshLicenses(businessId)
    if ((await workspacePlan(businessId)).plan !== 'free') url = PLAN_PATH
    else {
      await Promise.all(open.map((id) => stripe().checkout.sessions.expire(id)))
      const metadata = { kind: LICENSE_METADATA_KIND, business_id: business.id }
      const customer = await ensureCustomer(business, { email: user.email, name: user.fullName })
      const session = await stripe().checkout.sessions.create({
        mode: 'payment',
        customer,
        client_reference_id: business.id,
        line_items: [{ price: await ensureProPrice(), quantity: 1 }],
        // Cards (and the wallets that use them) are paid on the spot, so Pro starts straight away.
        allowed_payment_method_types: ['card'],
        metadata,
        payment_intent_data: { metadata, receipt_email: user.email },
        allow_promotion_codes: true,
        customer_update: { name: 'auto', address: 'auto' },
        success_url: `${siteUrl}${PLAN_PATH}/done`,
        cancel_url: `${siteUrl}${PLAN_PATH}`,
      })
      url = session.url
    }
  } catch (error) {
    console.error('Could not start the Pro checkout', error instanceof Error ? error.message : 'unknown error')
  }
  redirect(url ?? `${PLAN_PATH}?error=checkout`)
}
