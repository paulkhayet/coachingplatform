import 'server-only'
import { cache } from 'react'
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import type Stripe from 'stripe'
import { adminDb } from '@/db/server'
import { bookingPageHosts, bookingPages, businesses, clientLinks, memberships, offers, profiles, purchases } from '@/db/schema'
import { feeCents } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { CHECKOUT_MINUTES, SLOW_PAYMENTS } from '@/lib/payments'
import { senderMark } from '@/lib/sender-mark'
import { stripe } from '@/lib/stripe/server'
import { clientLinkUrl, makeClientLink, saveHosts, type ClientLinkDetails, type Exec } from './client-links'
import { CodeUsedUp, takeUse, type DiscountCode } from './discount-codes'
import { afterDiscount, offText } from './discounts'
import { hostSale, purchaseReceipt } from './emails'
import { formatCents } from './money'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import { clientLinkPage, paymentAccount } from './server'
import { sessionsText } from './sessions-left'

// What a business sells apart from its event types: packages of sessions (D-172), and payments for anything else (D-173).
// Whoever has the link can buy one, on the business's own Stripe account. Paying for a package makes the buyer their own
// client link (D-137), with a copy of the package's settings, so changing the package later never changes what they bought.

// ── Links ────────────────────────────────────────────────────────────────────────────────────────────

/** Keys of their own, so no link works as another kind. */
const key = (purpose: 'offers' | 'purchases') => {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, purpose) : null
}
const linkFor = (purpose: 'offers' | 'purchases', path: string) => (id: string) => { const k = key(purpose); return k ? `${siteUrl}${path}/${manageToken(id, k)}` : undefined }
const idFrom = (purpose: 'offers' | 'purchases') => (token: string) => { const k = key(purpose); return k ? verifyManageToken(token, k) : null }

/** Where anyone can buy it. */
export const offerUrl = linkFor('offers', '/o')
export const offerIdFromToken = idFrom('offers')
/** What someone bought, for them alone. */
export const purchaseUrl = linkFor('purchases', '/o/paid')
export const purchaseIdFromToken = idFrom('purchases')

// ── What's for sale ──────────────────────────────────────────────────────────────────────────────────

const find = () => adminDb().select({
  offer: offers, page: bookingPages, business: { id: businesses.id, name: businesses.name, slug: businesses.slug, kind: businesses.kind, logoPath: businesses.logoPath, brandColor: businesses.brandColor, timezone: businesses.timezone }, photoPath: profiles.avatarPath,
}).from(offers).innerJoin(businesses, eq(businesses.id, offers.businessId)).leftJoin(bookingPages, eq(bookingPages.id, offers.bookingPageId))
  .leftJoin(profiles, and(eq(businesses.kind, 'personal'), eq(profiles.id, businesses.createdBy)))

export type Offer = Awaited<ReturnType<typeof offerById>> & object

/** One thing for sale. Kept for the length of one request, since the layout and the page both need it. */
export const offerById = cache(async (id: string) => {
  const [r] = await find().where(eq(offers.id, id)).limit(1)
  return r ? { ...r.offer, page: r.page, business: r.business, photoPath: r.photoPath } : null
})

export type OfferKind = 'package' | 'payment'
const ofKind = (kind: OfferKind) => (kind === 'package' ? isNotNull(offers.sessions) : isNull(offers.sessions))

/** Everything of one kind a business sells, newest first, and how many people have bought each. */
export async function offersFor(businessId: string, kind: OfferKind) {
  const rows = await adminDb().select({ offer: offers, page: bookingPages }).from(offers).leftJoin(bookingPages, eq(bookingPages.id, offers.bookingPageId))
    .where(and(eq(offers.businessId, businessId), ofKind(kind))).orderBy(desc(offers.createdAt))
  const sold = rows.length ? await adminDb().select({ id: purchases.offerId, n: sql<number>`count(*)::int` }).from(purchases)
    .where(and(inArray(purchases.offerId, rows.map((r) => r.offer.id)), inArray(purchases.status, ['paid', 'refunded']))).groupBy(purchases.offerId) : []
  const count = new Map(sold.map((s) => [s.id, s.n]))
  return rows.map(({ offer, page }) => ({ ...offer, page, sold: count.get(offer.id) ?? 0 }))
}

/** Who has bought one, latest first. */
export const buyersOf = (offerId: string) => adminDb().select().from(purchases)
  .where(and(eq(purchases.offerId, offerId), inArray(purchases.status, ['paid', 'refunded']))).orderBy(desc(purchases.paidAt)).limit(200)

type Settings = ClientLinkDetails['settings']
type Host = ClientLinkDetails['host']

/** Adds a package and the settings for its sessions together. The caller checks who's asking, here and in changePackage. */
export const makePackage = (businessId: string, createdBy: string, about: { title: string; priceCents: number; sessions: number }, settings: Settings, host: Host) => adminDb().transaction(async (tx) => {
  const [page] = await tx.insert(bookingPages).values({
    ...settings, businessId, hostMembershipId: host.id, needsEveryone: host.everyone, active: true, unlisted: true, forClientLink: true, slug: `package-${crypto.randomUUID().replaceAll('-', '')}`,
  }).returning({ id: bookingPages.id })
  await saveHosts(tx, page.id, businessId, host.people)
  const [offer] = await tx.insert(offers).values({ ...about, businessId, createdBy, bookingPageId: page.id }).returning({ id: offers.id })
  return offer.id
})

/** Changes what the next person buys. Everyone who already has keeps what they bought. */
export const changePackage = (offer: { id: string; businessId: string; bookingPageId: string }, about: { title: string; priceCents: number; sessions: number }, settings: Settings, host?: Host) => adminDb().transaction(async (tx) => {
  await tx.update(bookingPages).set({ ...settings, updatedAt: new Date(), ...(host ? { hostMembershipId: host.id, needsEveryone: host.everyone, active: true } : {}) }).where(eq(bookingPages.id, offer.bookingPageId))
  if (host) {
    await tx.delete(bookingPageHosts).where(eq(bookingPageHosts.bookingPageId, offer.bookingPageId))
    await saveHosts(tx, offer.bookingPageId, offer.businessId, host.people)
  }
  await tx.update(offers).set(about).where(eq(offers.id, offer.id))
})

/** A package someone buys only works if somebody can host it. */
export const canBeBooked = async (offer: Pick<Offer, 'sessions' | 'page'>) => offer.sessions === null || Boolean(offer.page && (await clientLinkPage({ page: offer.page })))

// ── Buying ───────────────────────────────────────────────────────────────────────────────────────────

export type BuyResult = { ok: true; /** Where they go next: Stripe's page, or what they've bought if there's nothing to pay. */ url: string } | { ok: false; reason: 'gone' | 'unready' | 'code' }

/** Starts a purchase. With nothing to pay, because of a code, they have it at once. */
export async function buy(offer: Offer, who: { name: string; email: string }, discount: DiscountCode | undefined, now = new Date()): Promise<BuyResult> {
  if (offer.endedAt || !(await canBeBooked(offer))) return { ok: false, reason: 'gone' }
  const { price, off } = discount ? afterDiscount(offer.priceCents, discount) : { price: offer.priceCents, off: 0 }
  const account = price ? await paymentAccount(offer.businessId) : null
  if (price && !account) return { ok: false, reason: 'unready' }
  const until = new Date(now.getTime() + CHECKOUT_MINUTES * 60_000 + 60_000)
  const save = async (db: Exec) => (await db.insert(purchases).values({
    businessId: offer.businessId, offerId: offer.id, title: offer.title, sessions: offer.sessions, buyerName: who.name, buyerEmail: who.email,
    priceCents: price, discountCodeId: discount?.id ?? null, discountCents: off || null, stripeAccountId: account, expiresAt: until, createdAt: now,
  }).returning({ id: purchases.id }))[0].id
  let id: string
  try {
    id = discount ? await takeUse(discount.id, adminDb(), save, now) : await save(adminDb())
  } catch (error) {
    if (error instanceof CodeUsedUp) return { ok: false, reason: 'code' }
    throw error
  }
  const mine = purchaseUrl(id)!
  if (!account) {
    if (await adminDb().transaction((tx) => markPaid(eq(purchases.id, id), null, tx, now))) await afterPurchase(id)
    return { ok: true, url: mine }
  }
  try {
    const fee = feeCents(price, (await workspacePlan(offer.businessId)).limits.feePercent)
    const about = [offer.business.name, offer.sessions && sessionsText(offer.sessions), discount && `${discount.code}: ${offText(discount)}`].filter(Boolean).join(' · ')
    const session = await stripe().checkout.sessions.create({
      mode: 'payment',
      customer_email: who.email,
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: price, product_data: { name: offer.title, description: about } } }],
      metadata: { purchase_id: id },
      payment_intent_data: { metadata: { purchase_id: id }, ...(fee ? { application_fee_amount: fee } : {}) },
      excluded_payment_method_types: [...SLOW_PAYMENTS],
      success_url: `${mine}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${offerUrl(offer.id)}?stopped=${purchaseUrl(id)!.split('/').pop()}`,
      expires_at: Math.floor(until.getTime() / 1000),
    }, { stripeAccount: account })
    await adminDb().update(purchases).set({ stripeCheckoutSessionId: session.id }).where(eq(purchases.id, id))
    return { ok: true, url: session.url! }
  } catch (error) {
    await stopBuying(id)
    throw error
  }
}

/** They came back from Stripe without paying, so a code they used is free again. */
export const stopBuying = (id: string) => adminDb().update(purchases).set({ status: 'expired' }).where(and(eq(purchases.id, id), eq(purchases.status, 'pending')))

export const expirePurchase = (sessionId: string, db: Exec = adminDb()) => db.update(purchases).set({ status: 'expired' }).where(and(eq(purchases.stripeCheckoutSessionId, sessionId), eq(purchases.status, 'pending')))

/**
 * Marks something paid, and makes a package's buyer their link. Gives back its id only to the call that did it, so what
 * follows happens once. No network calls, so it's safe inside a transaction. A payment that arrives late still counts:
 * nobody else could have taken it in the meantime.
 */
async function markPaid(which: SQL, paymentIntentId: string | null, tx: Exec, now: Date): Promise<string | null> {
  const [bought] = await tx.update(purchases).set({ status: 'paid', paidAt: now, stripePaymentIntentId: paymentIntentId, expiresAt: null })
    .where(and(which, inArray(purchases.status, ['pending', 'expired']))).returning()
  if (!bought) return null
  if (bought.sessions && bought.offerId) {
    const [offer] = await tx.select({ createdBy: offers.createdBy, page: bookingPages }).from(offers).innerJoin(bookingPages, eq(bookingPages.id, offers.bookingPageId)).where(eq(offers.id, bought.offerId)).limit(1)
    if (offer) {
      const hosts = await tx.select().from(bookingPageHosts).where(eq(bookingPageHosts.bookingPageId, offer.page.id))
      const { id: _id, businessId, slug: _slug, hostMembershipId, needsEveryone, guestPicks: _picks, active: _active, unlisted: _unlisted, forClientLink: _for, places: _places, archivedAt: _archived, createdAt: _made, updatedAt: _changed, ...settings } = offer.page
      const clientLinkId = await makeClientLink(businessId, offer.createdBy, {
        guestName: bought.buyerName, guestEmail: bought.buyerEmail, sessions: bought.sessions, settings,
        host: { id: hostMembershipId, everyone: needsEveryone, people: hosts.map(({ membershipId, pool, priority, hours, locationType, locationDetail }) => ({ id: membershipId, pool, priority, hours, locationType, locationDetail })) },
      }, tx)
      await tx.update(purchases).set({ clientLinkId }).where(eq(purchases.id, bought.id))
    }
  }
  return bought.id
}

export const confirmPaidPurchase = (sessionId: string, paymentIntentId: string | null, db: Exec = adminDb(), now = new Date()) =>
  db.transaction((tx) => markPaid(eq(purchases.stripeCheckoutSessionId, sessionId), paymentIntentId, tx, now))

/** For the page they come back to: if Stripe says it's paid but the webhook hasn't landed yet, confirm it now. */
export async function syncPurchase(id: string, sessionId: string) {
  const [p] = await adminDb().select().from(purchases).where(eq(purchases.id, id)).limit(1)
  if (!p || p.status !== 'pending' || p.stripeCheckoutSessionId !== sessionId || !p.stripeAccountId) return
  const session = await stripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: p.stripeAccountId })
  if (session.payment_status !== 'paid') return
  const done = await confirmPaidPurchase(sessionId, typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null))
  if (done) await afterPurchase(done)
}

/** The business gave money back in Stripe. All of it, and a package can't be booked with any more. What's booked stays on. */
export async function refundPurchase(charge: Pick<Stripe.Charge, 'payment_intent' | 'amount_refunded' | 'refunded'>, account: string, db: Exec = adminDb()) {
  const intent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!intent) return
  const [p] = await db.update(purchases).set({ refundedCents: sql`least(${charge.amount_refunded}::int, ${purchases.priceCents})`, ...(charge.refunded ? { status: 'refunded' as const } : {}) })
    .where(and(eq(purchases.stripePaymentIntentId, intent), eq(purchases.stripeAccountId, account))).returning()
  if (p?.clientLinkId && charge.refunded) await db.update(clientLinks).set({ endedAt: new Date() }).where(and(eq(clientLinks.id, p.clientLinkId), isNull(clientLinks.endedAt)))
}

/** What someone bought, for their own page. */
export async function purchaseById(id: string) {
  const [r] = await adminDb().select({ purchase: purchases, business: { id: businesses.id, name: businesses.name, timezone: businesses.timezone } }).from(purchases).innerJoin(businesses, eq(businesses.id, purchases.businessId)).where(eq(purchases.id, id)).limit(1)
  return r ? { ...r.purchase, business: r.business } : null
}

/** Who hears about a sale, and who the buyer writes back to: whoever set it up, or else the owner. */
async function sellerFor(businessId: string, createdBy: string | null) {
  const [seller] = await adminDb().select({ name: profiles.fullName, email: profiles.email }).from(memberships).innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.status, 'active'), or(eq(memberships.role, 'owner'), createdBy ? and(eq(memberships.role, 'admin'), eq(memberships.userId, createdBy)) : undefined)))
    .orderBy(sql`${memberships.userId} = ${createdBy} desc nulls last`).limit(1)
  return seller
}

/** "$360, with $90 off (SPRING20)", or that a code covered it. */
export const paidText = (p: Pick<typeof purchases.$inferSelect, 'priceCents' | 'discountCents'>, code?: string | null) =>
  p.priceCents ? `${formatCents(p.priceCents)}${p.discountCents ? `, with ${formatCents(p.discountCents)} off` : ''}${code ? ` (${code})` : ''}` : `Nothing, with ${code ?? 'a discount code'}`

/** The emails after something is bought: a receipt with their link, and a note to whoever sells it. */
export async function afterPurchase(id: string) {
  const p = await purchaseById(id)
  const offer = p?.offerId ? await offerById(p.offerId) : null
  if (!p || !offer) return
  const [seller, { limits }] = await Promise.all([sellerFor(p.businessId, offer.createdBy), workspacePlan(p.businessId)])
  const bookUrl = p.clientLinkId ? clientLinkUrl(p.clientLinkId) : undefined
  const about = { guestName: p.buyerName, businessName: offer.business.name, title: p.title, sessions: p.sessions, paid: paidText(p) }
  await Promise.all([
    sendEmail(p.buyerEmail, purchaseReceipt({ ...about, bookUrl, url: purchaseUrl(p.id)!, ...senderMark({ ...offer.business, photoPath: offer.photoPath }), color: limits.brandColor ? offer.business.brandColor : null, hideBranding: limits.hideBranding }), { replyTo: seller?.email ?? undefined, idempotencyKey: `purchase:${p.id}` }),
    seller?.email && sendEmail(seller.email, hostSale({ ...about, guestEmail: p.buyerEmail, url: `${siteUrl}/app/payments/${p.sessions ? 'packages' : 'links'}/${offer.id}` }), { replyTo: p.buyerEmail, idempotencyKey: `sale:${p.id}` }),
  ])
}
