import 'server-only'

import { cache } from 'react'
import type Stripe from 'stripe'
import { and, count, desc, eq, or, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, businesses, licenses, memberships, workspaceBillingCustomers, workspaceSubscriptions } from '@/db/schema'
import { billingCustomer } from '@/lib/stripe/billing'
import { isStripeConfigured, stripe, stripeLivemode } from '@/lib/stripe/server'
import {
  PAID_PLANS, PAID_STATUSES, PRO, planFromLookupKey, planLimits, priceLookupKey, upgradeMessage,
  type BillingInterval, type PaidPlan, type PlanId, type PlanLimits,
} from './plans'

// D-072: the workspace's plan comes from workspace_subscriptions, kept in step with Stripe by the
// webhook (and refreshed when the owner returns from Stripe). A personal account's Pro is in `licenses`
// instead (D-083, ./license.ts). Limits are checked here, on the server.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

export interface WorkspacePlan {
  plan: PlanId
  /** The paid plan on record, even when it has lapsed (plan is then 'free'). */
  subscribedPlan: PaidPlan | null
  status: string | null
  source: 'stripe' | 'complimentary' | null
  interval: BillingInterval | null
  seats: number
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  stripeSubscriptionId: string | null
  /** A personal account (D-077) can buy Pro but not the business plans; a business, the other way round. */
  personal: boolean
  /** A personal account's Pro (D-083). */
  license: { source: 'stripe' | 'complimentary'; amountCents: number; since: Date } | null
  limits: PlanLimits
}

export const workspacePlan = cache(async (businessId: string): Promise<WorkspacePlan> => {
  const [rows, [business], [license]] = await Promise.all([
    adminDb().select().from(workspaceSubscriptions)
      .where(and(eq(workspaceSubscriptions.businessId, businessId),
        or(eq(workspaceSubscriptions.livemode, stripeLivemode), eq(workspaceSubscriptions.source, 'complimentary')))),
    adminDb().select({ coaching: businesses.coachingEnabled, kind: businesses.kind }).from(businesses).where(eq(businesses.id, businessId)),
    adminDb().select({ source: licenses.source, amountCents: licenses.amountCents, since: licenses.createdAt }).from(licenses)
      .where(and(eq(licenses.businessId, businessId), eq(licenses.status, 'active'), or(eq(licenses.livemode, stripeLivemode), eq(licenses.source, 'complimentary'))))
      .orderBy(desc(licenses.createdAt)).limit(1),
  ])
  const row = rows.find((r) => r.source === 'complimentary') ?? rows[0]
  const paid = Boolean(row && (row.source === 'complimentary' || PAID_STATUSES.has(row.status)))
  const personal = business?.kind === 'personal'
  const plan: PlanId = paid && row ? row.plan : personal && license ? 'pro' : 'free'
  return {
    plan,
    subscribedPlan: row?.plan ?? null,
    status: row?.status ?? null,
    source: row?.source ?? null,
    interval: row?.billingInterval ?? null,
    seats: row?.seats ?? 1,
    currentPeriodEnd: row?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: row?.cancelAtPeriodEnd ?? false,
    stripeSubscriptionId: row?.stripeSubscriptionId ?? null,
    personal,
    license: (personal && license) || null,
    limits: planLimits(plan, row?.seats ?? 1, business?.coaching ?? false),
  }
})

export async function activeMemberCount(businessId: string, db: Exec = adminDb()) {
  const [r] = await db.select({ n: count() }).from(memberships).where(and(eq(memberships.businessId, businessId), eq(memberships.status, 'active')))
  return r?.n ?? 0
}

/** Null when allowed; otherwise the message to show. */
export async function checkFeature(businessId: string, feature: 'paidCalls' | 'zoom' | 'clients' | 'teamDashboard'): Promise<string | null> {
  const { limits, personal } = await workspacePlan(businessId)
  return limits[feature] ? null : upgradeMessage(feature, personal)
}

/** Whether one more active booking page fits the plan (excluding `exceptPageId`, the page being saved). */
export async function checkBookingPageLimit(businessId: string, exceptPageId?: string): Promise<string | null> {
  const { limits, personal } = await workspacePlan(businessId)
  if (limits.bookingPages === null) return null
  const [r] = await adminDb().select({ n: count() }).from(bookingPages)
    .where(and(eq(bookingPages.businessId, businessId), eq(bookingPages.active, true),
      exceptPageId ? sql`${bookingPages.id} <> ${exceptPageId}` : undefined))
  if ((r?.n ?? 0) < limits.bookingPages) return null
  return upgradeMessage('bookingPages', personal)
}

/** Inviting people needs the Team plan; Team grows with the team, billed per person. */
export async function checkCanInvite(businessId: string): Promise<string | null> {
  const { plan, personal } = await workspacePlan(businessId)
  return plan === 'team' ? null : upgradeMessage('people', personal)
}

// ── Stripe ─────────────────────────────────────────────────────────────────────────────────────────

/** The Stripe price for a plan, matching PAID_PLANS. */
export function ensurePrice(plan: PaidPlan, interval: BillingInterval): Promise<string> {
  const { name, cents } = PAID_PLANS[plan]
  return ensureStripePrice({
    key: priceLookupKey(plan, interval), amount: cents[interval], plan, name, nickname: `${name} (${interval}ly)`,
    recurring: { interval, usage_type: 'licensed' }, metadata: { plan, interval },
  })
}

/** The Stripe price for Pro, matching PRO: a single payment (D-083). */
export const ensureProPrice = () => ensureStripePrice({ key: PRO.lookupKey, amount: PRO.cents, plan: 'pro', name: PRO.name, nickname: `${PRO.name} (once)`, metadata: { plan: 'pro' } })

/**
 * Finds a price by its lookup key, creating it (and its product) the first time, in test or live mode.
 * When our price changes, a new Stripe price takes over the lookup key, so new checkouts and plan
 * switches charge the new amount while existing subscribers keep the price they signed up at.
 */
async function ensureStripePrice({ key, amount, plan, name, nickname, recurring, metadata }: {
  key: string; amount: number; plan: PaidPlan | 'pro'; name: string; nickname: string; recurring?: Stripe.PriceCreateParams.Recurring; metadata: Record<string, string>
}): Promise<string> {
  const found = await stripe().prices.list({ lookup_keys: [key], active: true, limit: 1 })
  const current = found.data[0]
  if (current && current.unit_amount === amount && current.currency === 'usd') return current.id
  const productId = `schedulefast_${plan}`
  const product = await stripe().products.retrieve(productId).catch(() => null)
    ?? await stripe().products.create({ id: productId, name: `schedulefa.st ${name}`, metadata: { plan } })
  try {
    const price = await stripe().prices.create({
      product: product.id, currency: 'usd', unit_amount: amount, lookup_key: key, transfer_lookup_key: Boolean(current),
      recurring, nickname, tax_behavior: 'exclusive', metadata,
    })
    // The old price stays attached to existing subscriptions; it just stops being offered.
    if (current) await stripe().prices.update(current.id, { active: false }).catch(() => undefined)
    return price.id
  } catch (error) {
    // Another request created it at the same moment.
    const again = await stripe().prices.list({ lookup_keys: [key], active: true, limit: 1 })
    if (again.data[0]?.unit_amount === amount) return again.data[0].id
    throw error
  }
}

/** The workspace's Stripe customer (one per business and mode), created the first time. */
export async function ensureCustomer(business: { id: string; name: string }, owner: { email: string; name: string }): Promise<string> {
  const db = adminDb()
  const [row] = await db.select({ id: workspaceBillingCustomers.stripeCustomerId }).from(workspaceBillingCustomers)
    .where(and(eq(workspaceBillingCustomers.businessId, business.id), eq(workspaceBillingCustomers.livemode, stripeLivemode)))
  if (row) return row.id
  const customer = await stripe().customers.create({
    name: business.name, email: owner.email, metadata: { business_id: business.id, owner_name: owner.name },
  }, { idempotencyKey: `workspace-customer-${business.id}-${stripeLivemode ? 'live' : 'test'}` })
  await db.insert(workspaceBillingCustomers).values({ businessId: business.id, livemode: stripeLivemode, stripeCustomerId: customer.id }).onConflictDoNothing()
  const [saved] = await db.select({ id: workspaceBillingCustomers.stripeCustomerId }).from(workspaceBillingCustomers)
    .where(and(eq(workspaceBillingCustomers.businessId, business.id), eq(workspaceBillingCustomers.livemode, stripeLivemode)))
  return saved.id
}

async function businessForCustomer(customerId: string, livemode: boolean, db: Exec) {
  const [row] = await db.select({ businessId: workspaceBillingCustomers.businessId }).from(workspaceBillingCustomers)
    .where(and(eq(workspaceBillingCustomers.stripeCustomerId, customerId), eq(workspaceBillingCustomers.livemode, livemode)))
  return row?.businessId ?? null
}

/**
 * Records a schedulefa.st subscription from Stripe. Ignores subscriptions that aren't ours, and never
 * lets an older subscription overwrite a newer one or a complimentary plan.
 */
export async function syncStripeSubscription(sub: Stripe.Subscription, db: Exec = adminDb()) {
  const item = sub.items.data[0]
  const parsed = planFromLookupKey(item?.price.lookup_key)
  if (!item || !parsed) return
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const named = sub.metadata.business_id || await businessForCustomer(customerId, sub.livemode, db)
  if (!named) return
  // Deleting an account ends its subscription (D-084), so Stripe's last word on it can arrive after it's gone.
  const [business] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, named))
  if (!business) return
  const businessId = business.id
  const values = {
    businessId, livemode: sub.livemode, source: 'stripe' as const, plan: parsed.plan, billingInterval: parsed.interval,
    status: sub.status, seats: Math.max(1, Math.min(1000, item.quantity ?? 1)), stripeSubscriptionId: sub.id,
    currentPeriodEnd: item.current_period_end ? new Date(item.current_period_end * 1000) : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end || Boolean(sub.cancel_at), updatedAt: new Date(),
  }
  const ended = sub.status === 'canceled' || sub.status === 'incomplete_expired'
  await db.insert(workspaceSubscriptions).values(values).onConflictDoUpdate({
    target: [workspaceSubscriptions.businessId, workspaceSubscriptions.livemode],
    set: values,
    // A newer live subscription wins; an ended one only updates its own row; complimentary rows stay.
    setWhere: sql`${workspaceSubscriptions.source} = 'stripe' and (${workspaceSubscriptions.stripeSubscriptionId} = ${sub.id} or ${!ended})`,
  })
}

/** Pulls the workspace's current subscription from Stripe (after checkout, or when the webhook is late). */
export async function refreshWorkspaceSubscription(businessId: string) {
  if (!isStripeConfigured) return
  const [row] = await adminDb().select({ id: workspaceBillingCustomers.stripeCustomerId }).from(workspaceBillingCustomers)
    .where(and(eq(workspaceBillingCustomers.businessId, businessId), eq(workspaceBillingCustomers.livemode, stripeLivemode)))
  if (!row) return
  const { data } = await stripe().subscriptions.list({ customer: row.id, status: 'all', limit: 10 })
  const ours = data.filter((s) => planFromLookupKey(s.items.data[0]?.price.lookup_key))
  const current = ours.find((s) => !['canceled', 'incomplete_expired'].includes(s.status)) ?? ours[0]
  if (current) await syncStripeSubscription(current)
}

/** Ends everything we could still charge a workspace for, before it's deleted (D-084). */
export async function endBilling(businessId: string) {
  const customer = await billingCustomer(businessId)
  if (!customer) return
  // A payment page left open in another tab could still be paid.
  const { data: open } = await stripe().checkout.sessions.list({ customer, status: 'open', limit: 100 })
  for (const session of open) await stripe().checkout.sessions.expire(session.id)
  const { data: subscriptions } = await stripe().subscriptions.list({ customer, limit: 100 })
  for (const sub of subscriptions) if (!['canceled', 'incomplete_expired'].includes(sub.status)) await stripe().subscriptions.cancel(sub.id)
}

/**
 * Team is billed per seat (D-072, D-075). The owner chooses how many seats to pay for; when the team
 * grows past that, a seat is added automatically (charged, prorated) so nobody is blocked from joining.
 * Seats are never removed automatically: the owner lowers them in Settings → Subscription.
 */
export async function syncSeats(businessId: string) {
  try {
    const plan = await adminDb().select().from(workspaceSubscriptions)
      .where(and(eq(workspaceSubscriptions.businessId, businessId), eq(workspaceSubscriptions.livemode, stripeLivemode), eq(workspaceSubscriptions.source, 'stripe')))
    const row = plan[0]
    if (!row?.stripeSubscriptionId || row.plan !== 'team' || !PAID_STATUSES.has(row.status) || !isStripeConfigured) return
    const people = Math.max(1, await activeMemberCount(businessId))
    const sub = await stripe().subscriptions.retrieve(row.stripeSubscriptionId)
    const item = sub.items.data[0]
    if (!item || (item.quantity ?? 1) >= people) return
    const updated = await stripe().subscriptions.update(sub.id, { items: [{ id: item.id, quantity: people }], proration_behavior: 'always_invoice' })
    await syncStripeSubscription(updated)
  } catch (error) {
    // Billing catches up on the next change or webhook; never block team changes on Stripe.
    console.error('Could not update Team seats', error instanceof Error ? error.message : 'unknown error')
  }
}
