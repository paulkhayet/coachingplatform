import 'server-only'

import type Stripe from 'stripe'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { businesses, licenses } from '@/db/schema'
import { billingCustomer } from '@/lib/stripe/billing'
import { stripe } from '@/lib/stripe/server'

// D-083: Pro is bought once, through a Checkout session on our own Stripe account. The purchase is recorded
// by the webhook or when the buyer comes back from Stripe, whichever is first, and only once either way.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

/** Marks a Checkout session as a Pro purchase (metadata.kind). */
export const LICENSE_METADATA_KIND = 'license'

/** What `licenseFromSession` needs to see to tell a refunded purchase from a good one. */
const WITH_CHARGE = 'payment_intent.latest_charge'

/** The license a Checkout session paid for, or null if it isn't a finished, paid Pro purchase. */
export function licenseFromSession(session: Stripe.Checkout.Session) {
  const businessId = session.metadata?.business_id
  if (session.metadata?.kind !== LICENSE_METADATA_KIND || !businessId) return null
  // A promo code can make it free: that's complete with nothing to pay.
  if (session.status !== 'complete' || session.payment_status === 'unpaid') return null
  const intent = session.payment_intent
  const charge = typeof intent === 'object' ? intent?.latest_charge : null
  const refunded = typeof charge === 'object' && Boolean(charge?.refunded)
  return {
    businessId, product: 'pro' as const, source: 'stripe' as const, livemode: session.livemode, amountCents: session.amount_total ?? 0,
    stripeCheckoutSessionId: session.id, stripePaymentIntentId: typeof intent === 'string' ? intent : (intent?.id ?? null),
    status: refunded ? ('refunded' as const) : ('active' as const), refundedAt: refunded ? new Date() : null,
  }
}

async function saveLicense(session: Stripe.Checkout.Session, db: Exec) {
  const license = licenseFromSession(session)
  if (!license) return
  const [business] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, license.businessId))
  if (!business) {
    // Failing would only make Stripe send it again. Someone has to refund this one.
    console.error(`Pro was paid for an account that no longer exists (Checkout session ${session.id})`)
    return
  }
  // Seen before: nothing changes, unless it has been refunded since.
  await db.insert(licenses).values(license).onConflictDoUpdate({
    target: licenses.stripeCheckoutSessionId,
    set: { status: 'refunded', refundedAt: new Date() },
    setWhere: sql`excluded.status = 'refunded' and ${licenses.status} = 'active'`,
  })
}

/** Records a Pro purchase. Reads the session fresh, since a late event may arrive after a refund. */
export async function recordLicensePurchase(sessionId: string, db: Exec = adminDb()) {
  await saveLicense(await stripe().checkout.sessions.retrieve(sessionId, { expand: [WITH_CHARGE] }), db)
}

/** Our own Stripe account refunded a charge. All of it ends Pro; part of it doesn't. */
export async function endRefundedLicense(charge: Stripe.Charge, db: Exec = adminDb()) {
  const intent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!charge.refunded || !intent) return
  await db.update(licenses).set({ status: 'refunded', refundedAt: new Date() })
    .where(and(eq(licenses.stripePaymentIntentId, intent), eq(licenses.status, 'active')))
}

/** Checks Stripe for an account's Pro purchases, so nobody waits on the webhook. Returns the ones still open. */
export async function refreshLicenses(businessId: string) {
  const customer = await billingCustomer(businessId)
  if (!customer) return []
  const { data } = await stripe().checkout.sessions.list({ customer, limit: 20, expand: [`data.${WITH_CHARGE}`] })
  const ours = data.filter((s) => s.metadata?.kind === LICENSE_METADATA_KIND && s.metadata.business_id === businessId)
  for (const session of ours) await saveLicense(session, adminDb())
  return ours.filter((s) => s.status === 'open').map((s) => s.id)
}
