import 'server-only'

import type Stripe from 'stripe'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { businesses, licenses } from '@/db/schema'
import { siteUrl } from '@/lib/env'
import { report } from '@/lib/report'
import { PLAN_PATH, TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { billingCustomer } from '@/lib/stripe/billing'
import { stripe } from '@/lib/stripe/server'
import { MAX_TEAM_SEATS } from './plans'
import { ensureCustomer } from './server'

// Pro (D-083) and a team's seats (D-086) are bought once, through a Checkout session on our own Stripe
// account. The purchase is recorded by the webhook or when the buyer comes back from Stripe, whichever is
// first, and only once either way.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

/** Marks a Checkout session as one of these purchases (metadata.kind). */
export const LICENSE_METADATA_KIND = 'license'

/** What `licenseFromSession` needs to see to tell a refunded purchase from a good one. */
const WITH_CHARGE = 'payment_intent.latest_charge'

/** The license a Checkout session paid for, or null if it isn't a finished, paid purchase of ours. */
export function licenseFromSession(session: Stripe.Checkout.Session) {
  const businessId = session.metadata?.business_id
  if (session.metadata?.kind !== LICENSE_METADATA_KIND || !businessId) return null
  // A promo code can make it free: that's complete with nothing to pay.
  if (session.status !== 'complete' || session.payment_status === 'unpaid') return null
  const intent = session.payment_intent
  const charge = typeof intent === 'object' ? intent?.latest_charge : null
  const refunded = typeof charge === 'object' && Boolean(charge?.refunded)
  const team = session.metadata.product === 'team'
  const seats = team ? Number(session.metadata.seats) : 1
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_TEAM_SEATS) throw new Error(`Checkout session ${session.id} doesn’t say how many seats it was for`)
  return {
    businessId, product: team ? ('team' as const) : ('pro' as const), seats, source: 'stripe' as const, livemode: session.livemode, amountCents: session.amount_total ?? 0,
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
    report(`A plan was paid for an account that no longer exists (Checkout session ${session.id})`)
    return
  }
  const teamName = session.metadata?.team_name
  await db.transaction(async (tx) => {
    // Seen before: nothing changes, unless it has been refunded since.
    await tx.insert(licenses).values(license).onConflictDoUpdate({
      target: licenses.stripeCheckoutSessionId,
      set: { status: 'refunded', refundedAt: new Date() },
      setWhere: sql`excluded.status = 'refunded' and ${licenses.status} = 'active'`,
    })
    if (teamName && license.status === 'active') await becomeTeam(license.businessId, teamName, tx)
  })
}

/**
 * Turns a personal account into a team's (D-133). It's the same account under a new name, so its link, event
 * types, bookings and Stripe stay. Pro, if they have it, becomes the seat of the person who bought it. Only
 * ever happens once: after that it isn't a personal account, so telling us again can't undo a later new name.
 */
async function becomeTeam(businessId: string, name: string, db: Exec) {
  const [turned] = await db.update(businesses).set({ kind: 'business', name })
    .where(and(eq(businesses.id, businessId), eq(businesses.kind, 'personal'))).returning({ id: businesses.id })
  if (turned) await db.update(licenses).set({ product: 'team' }).where(and(eq(licenses.businessId, businessId), eq(licenses.product, 'pro')))
}

/** Records a purchase. Reads the session fresh, since a late event may arrive after a refund. */
export async function recordLicensePurchase(sessionId: string, db: Exec = adminDb()) {
  await saveLicense(await stripe().checkout.sessions.retrieve(sessionId, { expand: [WITH_CHARGE] }), db)
}

/** Our own Stripe account refunded a charge. All of it ends what that charge paid for; part of it doesn't. */
export async function endRefundedLicense(charge: Stripe.Charge, db: Exec = adminDb()) {
  const intent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!charge.refunded || !intent) return
  await db.update(licenses).set({ status: 'refunded', refundedAt: new Date() })
    .where(and(eq(licenses.stripePaymentIntentId, intent), eq(licenses.status, 'active')))
}

/** Checks Stripe for an account's purchases, so nobody waits on the webhook. Returns the ones still open. */
export async function refreshLicenses(businessId: string) {
  const customer = await billingCustomer(businessId)
  if (!customer) return []
  const { data } = await stripe().checkout.sessions.list({ customer, limit: 20, expand: [`data.${WITH_CHARGE}`] })
  const ours = data.filter((s) => s.metadata?.kind === LICENSE_METADATA_KIND && s.metadata.business_id === businessId)
  for (const session of ours) await saveLicense(session, adminDb())
  return ours.filter((s) => s.status === 'open').map((s) => s.id)
}

/** What someone is about to buy, worked out once we know everything they already have. Null when there's nothing to buy. */
export type Order = {
  product: 'pro' | 'team'
  seats: number
  items: { price: string; quantity: number }[]
  /** For a personal account that becomes a team's once this is paid (D-133): what to call it. */
  teamName?: string
} | null

/** Opens Stripe's payment page for an order. Returns its address, or null when there was nothing to buy. A `newcomer` is shown their link afterwards. */
export async function startPurchase(business: { id: string; name: string }, buyer: { email: string; name: string }, order: () => Promise<Order>, newcomer = false): Promise<string | null> {
  // So nobody pays twice: pick up a payment that hasn't reached us yet, and close checkouts left open in
  // other tabs. If one of those is being paid right now, closing it fails and this stops here.
  const open = await refreshLicenses(business.id)
  const wanted = await order()
  if (!wanted) return null
  await Promise.all(open.map((id) => stripe().checkout.sessions.expire(id)))
  const metadata = { kind: LICENSE_METADATA_KIND, business_id: business.id, product: wanted.product, seats: String(wanted.seats), ...(wanted.teamName && { team_name: wanted.teamName }) }
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    customer: await ensureCustomer(business, buyer),
    client_reference_id: business.id,
    line_items: wanted.items,
    // Cards (and the wallets that use them) are paid on the spot, so the plan starts straight away.
    allowed_payment_method_types: ['card'],
    metadata,
    payment_intent_data: { metadata, receipt_email: buyer.email },
    allow_promotion_codes: true,
    customer_update: { name: 'auto', address: 'auto' },
    success_url: `${siteUrl}${PLAN_PATH}/done${wanted.teamName ? '?team=1' : newcomer && wanted.product === 'pro' ? '?new=1' : ''}`,
    cancel_url: `${siteUrl}${wanted.teamName ? TEAM_UPGRADE_PATH : PLAN_PATH}`,
  })
  if (!session.url) throw new Error('Stripe didn’t give the checkout an address')
  return session.url
}
