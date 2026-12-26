import 'server-only'

import { cache } from 'react'
import { TransactionRollbackError, and, count, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, businesses, invitations, licenses, memberships, workspaceBillingCustomers, workspaceSubscriptions } from '@/db/schema'
import { billingCustomer } from '@/lib/stripe/billing'
import { stripe, stripeLivemode } from '@/lib/stripe/server'
import { PRO, TEAM, planLimits, upgradeMessage, type PlanId, type PlanLimits } from './plans'

// What an account can do comes from what was bought once, in `licenses` (D-083, D-086, ./license.ts), plus any
// plan the founder gave away in `workspace_subscriptions`. Limits are checked here, on the server.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

export interface WorkspacePlan {
  plan: PlanId
  /** A personal account (D-077) can have Pro, and a business can have Team. */
  personal: boolean
  /** How many people the plan is for: a team's seats, and otherwise just the one. */
  seats: number
  /** What was paid for and hasn't been refunded, newest first. Anything else they have was given to them. */
  bought: { amountCents: number; seats: number; since: Date }[]
  limits: PlanLimits
}

export async function readPlan(businessId: string, db: Exec = adminDb()): Promise<WorkspacePlan> {
  const [[business], active, given] = await Promise.all([
    db.select({ coaching: businesses.coachingEnabled, kind: businesses.kind }).from(businesses).where(eq(businesses.id, businessId)),
    db.select({ product: licenses.product, source: licenses.source, amountCents: licenses.amountCents, seats: licenses.seats, since: licenses.createdAt }).from(licenses)
      .where(and(eq(licenses.businessId, businessId), eq(licenses.status, 'active'), or(eq(licenses.livemode, stripeLivemode), eq(licenses.source, 'complimentary'))))
      .orderBy(desc(licenses.createdAt)),
    db.select({ seats: workspaceSubscriptions.seats }).from(workspaceSubscriptions)
      .where(and(eq(workspaceSubscriptions.businessId, businessId), eq(workspaceSubscriptions.source, 'complimentary'))),
  ])
  const personal = business?.kind === 'personal'
  const owned = active.filter((row) => row.product === (personal ? 'pro' : 'team'))
  const total = [...owned, ...given].reduce((sum, row) => sum + row.seats, 0)
  const plan: PlanId = !total ? 'free' : personal ? 'pro' : 'team'
  const seats = plan === 'team' ? total : 1
  return {
    plan, personal, seats,
    bought: owned.filter((row) => row.source === 'stripe').map(({ amountCents, seats, since }) => ({ amountCents, seats, since })),
    limits: planLimits(plan, seats, business?.coaching ?? false),
  }
}

/** The account's plan, read once however many parts of a page ask. */
export const workspacePlan = cache((businessId: string) => readPlan(businessId))

/** The same answer as `readPlan` (is it on a paid plan?), as a condition for a query over many accounts. */
export const onPaidPlan = (businessId: PgColumn) => sql`(exists (select 1 from ${workspaceSubscriptions} ws where ws.business_id = ${businessId} and ws.source = 'complimentary')
  or exists (select 1 from ${licenses} l join ${businesses} b on b.id = l.business_id where l.business_id = ${businessId}
    and l.product = case b.kind when 'personal' then 'pro' else 'team' end and l.status = 'active' and (l.source = 'complimentary' or l.livemode = ${stripeLivemode})))`

export async function activeMemberCount(businessId: string, db: Exec = adminDb()) {
  const [r] = await db.select({ n: count() }).from(memberships).where(and(eq(memberships.businessId, businessId), eq(memberships.status, 'active')))
  return r?.n ?? 0
}

/** Null when allowed; otherwise the message to show. */
export async function checkFeature(businessId: string, feature: 'zoom' | 'clients' | 'teamDashboard'): Promise<string | null> {
  const { limits, personal } = await workspacePlan(businessId)
  return limits[feature] ? null : upgradeMessage(feature, personal)
}

/** Whether one more active booking page fits the plan (excluding `exceptPageId`, the page being saved). */
export async function checkBookingPageLimit(businessId: string, exceptPageId?: string): Promise<string | null> {
  const full = await pagesInTheWay(businessId, exceptPageId)
  return full ? upgradeMessage('bookingPages', (await workspacePlan(businessId)).personal) : null
}

export type ActivePage = { id: string; title: string; hostMembershipId: string | null }

/** The active pages that use up the plan (D-129), oldest first, or null while there's room for one more. */
export async function pagesInTheWay(businessId: string, exceptPageId?: string): Promise<ActivePage[] | null> {
  const { limits } = await workspacePlan(businessId)
  if (limits.bookingPages === null) return null
  const rows = await adminDb().select({ id: bookingPages.id, title: bookingPages.title, hostMembershipId: bookingPages.hostMembershipId }).from(bookingPages)
    .where(and(eq(bookingPages.businessId, businessId), eq(bookingPages.active, true),
      exceptPageId ? ne(bookingPages.id, exceptPageId) : undefined))
    .orderBy(bookingPages.createdAt)
  return rows.length < limits.bookingPages ? null : rows
}

/**
 * Turns one page on and the other off together (D-130), so there's never a moment with both on, or a failure that
 * leaves neither. False, with nothing changed, if the first can't be turned on. The caller checks who's asking.
 */
export async function swapActivePages(businessId: string, on: string, off: string): Promise<boolean> {
  return adminDb().transaction(async (tx) => {
    // `updated_at` stays as it was: a form that's open starts again when it changes, and loses what's been typed.
    const rows = await tx.update(bookingPages).set({ active: sql`${bookingPages.id} = ${on}` })
      .where(and(eq(bookingPages.businessId, businessId), or(eq(bookingPages.id, on), eq(bookingPages.id, off)), isNull(bookingPages.archivedAt)))
      .returning({ id: bookingPages.id })
    if (!rows.some((r) => r.id === on)) tx.rollback()
    return true
  }).catch((error) => {
    if (error instanceof TransactionRollbackError) return false
    throw error
  })
}

/**
 * Whether there's a seat for one more person (D-086). An open invitation holds one until it's accepted,
 * cancelled or expires, so nobody is invited to a team they can't join. `acceptInvitation` has the last word.
 */
export async function checkCanInvite(businessId: string, email: string): Promise<string | null> {
  const { plan, personal, seats } = await workspacePlan(businessId)
  if (plan !== 'team') return upgradeMessage('people', personal)
  const people = await activeMemberCount(businessId)
  // Inviting the same person again replaces their invitation, so it doesn't need a second seat.
  const invited = await adminDb().$count(invitations, and(eq(invitations.businessId, businessId), isNull(invitations.acceptedAt),
    gt(invitations.expiresAt, new Date()), ne(invitations.email, email.trim().toLowerCase())))
  if (people + invited < seats) return null
  const taken = seats === 1 ? 'Your team’s only seat is taken' : `All ${seats} of your team’s seats are taken`
  return invited
    ? `${taken}, counting ${invited === 1 ? 'the invitation' : `the ${invited} invitations`} waiting for an answer. Cancel one, or add seats in Settings → Plan.`
    : `${taken}. Add seats in Settings → Plan.`
}

// ── Stripe ─────────────────────────────────────────────────────────────────────────────────────────

/** Stripe's price for Pro, matching PRO. */
export const proPrice = () => ensureStripePrice({ ...PRO, product: 'schedulefast_pro', name: 'schedulefa.st Pro' })

/** Stripe's prices for Team, matching TEAM. Two products, so the payment page says which is which. */
export const teamPrice = (person: 'first' | 'extra') => ensureStripePrice({
  ...TEAM[person], product: `schedulefast_team_${person}`, name: person === 'first' ? 'schedulefa.st Team, first person' : 'schedulefa.st Team, extra person',
})

/**
 * Finds a price by its lookup key, creating it (and its product) the first time, in test or live mode.
 * When our price changes, a new Stripe price takes over the lookup key.
 */
async function ensureStripePrice({ lookupKey, cents, product, name }: { lookupKey: string; cents: number; product: string; name: string }): Promise<string> {
  const find = async () => (await stripe().prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })).data[0]
  const current = await find()
  if (current && current.unit_amount === cents && current.currency === 'usd') return current.id
  try {
    const { id } = await stripe().products.retrieve(product).catch(() => null) ?? await stripe().products.create({ id: product, name })
    const price = await stripe().prices.create({
      product: id, currency: 'usd', unit_amount: cents, lookup_key: lookupKey, transfer_lookup_key: Boolean(current), nickname: name, tax_behavior: 'exclusive',
    })
    if (current) await stripe().prices.update(current.id, { active: false }).catch(() => undefined)
    return price.id
  } catch (error) {
    // Another request created it at the same moment.
    const again = await find()
    if (again?.unit_amount === cents) return again.id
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
