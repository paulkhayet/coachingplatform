import 'server-only'
import type Stripe from 'stripe'
import { eq, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { stripeAccounts, stripeEvents } from '@/db/schema'
import { accountFields } from '@/lib/payments'
import { stripe } from '@/lib/stripe/server'
import { afterPaidCheckout, confirmPaidCheckout, expireCheckout } from '@/lib/booking/server'
import { afterInvoicePaid, applyInvoice } from '@/lib/booking/invoices'
import { afterPurchase, confirmPaidPurchase, expirePurchase, refundPurchase } from '@/lib/booking/offers'
import { LICENSE_METADATA_KIND, endRefundedLicense, recordLicensePurchase } from '@/lib/billing/license'
import { report } from '@/lib/report'

/** Work to do after the event's database changes are committed (emails, calendar), at most once. */
type AfterCommit = (() => Promise<void>) | void

type Tx = Parameters<Parameters<AdminDb['transaction']>[0]>[0]

/**
 * Record a verified Stripe event and apply it, exactly once. The insert and its effects share one
 * transaction: if applying fails, nothing is recorded and Stripe's retry gets another go. A second
 * delivery of the same event waits on the first one's row lock, then finds it and does nothing.
 *
 * @returns false when the event had already been processed.
 */
export async function processStripeEvent(event: Stripe.Event): Promise<boolean> {
  const box: { after: AfterCommit } = { after: undefined }
  const fresh = await adminDb().transaction(async (tx) => {
    const inserted = await tx
      .insert(stripeEvents)
      .values({
        id: event.id,
        type: event.type,
        account: event.account ?? null,
        livemode: event.livemode,
        stripeCreatedAt: new Date(event.created * 1000),
      })
      .onConflictDoNothing()
      .returning({ id: stripeEvents.id })
    if (inserted.length === 0) return false
    box.after = await applyEvent(tx, event)
    return true
  })
  const after = box.after
  if (fresh && after) {
    // The event is already recorded, so a failure here must not make Stripe retry it.
    try {
      await after()
    } catch (error) {
      report(`Follow-up for Stripe event ${event.id} failed`, error)
    }
  }
  return fresh
}

async function applyEvent(tx: Tx, event: Stripe.Event): Promise<AfterCommit> {
  switch (event.type) {
    case 'checkout.session.completed':
    // The same, for money that took days to clear. A booking whose time has gone by then is refunded (D-131).
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object
      // Someone bought Pro (D-083) or seats for their team (D-086). Only on our own account: a business could put anything on its own sessions.
      if (!event.account && session.metadata?.kind === LICENSE_METADATA_KIND) return recordLicensePurchase(session.id, tx)
      // A guest paid for a booked call on the business's Stripe account. Confirm it (once), then
      // add it to the calendar and send emails after the commit.
      if (session.mode !== 'payment' || session.payment_status !== 'paid') return
      const paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null)
      // A package or a payment (D-172). Which one is only ever found by the session, never by what's written on it.
      if (session.metadata?.purchase_id) {
        const bought = await confirmPaidPurchase(session.id, paymentIntent, tx)
        return bought ? () => afterPurchase(bought) : undefined
      }
      const result = await confirmPaidCheckout(session.id, paymentIntent, tx)
      return result.confirmed || result.refundLate ? () => afterPaidCheckout(result) : undefined
    }
    case 'checkout.session.expired': {
      await expireCheckout(event.data.object.id, tx)
      await expirePurchase(event.data.object.id, tx)
      return
    }
    // An invoice a business sent was paid, cancelled or given up on, here or in its Stripe Dashboard (D-174).
    case 'invoice.paid':
    case 'invoice.voided':
    case 'invoice.marked_uncollectible': {
      const paid = event.account ? await applyInvoice(event.data.object, event.account, tx) : null
      return paid ? () => afterInvoicePaid(paid) : undefined
    }
    case 'account.updated': {
      const account = event.data.object
      await tx
        .update(stripeAccounts)
        .set({ ...accountFields(account), updatedAt: sql`now()` })
        .where(eq(stripeAccounts.stripeAccountId, account.id))
      return
    }
    case 'account.application.deauthorized': {
      // The business disconnected schedulefa.st from its Stripe account.
      if (!event.account) return
      await tx
        .update(stripeAccounts)
        .set({ disconnectedAt: sql`now()`, chargesEnabled: false, payoutsEnabled: false, updatedAt: sql`now()` })
        .where(eq(stripeAccounts.stripeAccountId, event.account))
      return
    }
    case 'charge.refunded': {
      // On our own account: a refund of Pro or of a team's seats (D-083, D-086).
      if (!event.account) return endRefundedLicense(event.data.object, tx)
      await refundPurchase(event.data.object, event.account, tx)
      await returnFee(event.data.object)
      return
    }
    default:
      // Recorded but not acted on yet. Payment, refund and dispute events arrive with checkout (phase 2+).
      return
  }
}

/**
 * Gives back our share of what a guest was refunded (D-124), whether the refund was made here or in the business's
 * Stripe Dashboard. If this fails, Stripe sends the event again. The key comes from what was returned before, so two
 * refunds at once can't return the same part twice.
 */
async function returnFee(charge: Stripe.Charge) {
  if (!charge.application_fee) return
  const id = typeof charge.application_fee === 'string' ? charge.application_fee : charge.application_fee.id
  // Another app the business uses with Stripe may have taken this one, and then we can't see it.
  const fee = await stripe().applicationFees.retrieve(id).catch((error: { code?: string }) => { if (error.code === 'resource_missing') return null; throw error })
  if (!fee) return
  const due = Math.round((fee.amount * charge.amount_refunded) / charge.amount) - fee.amount_refunded
  if (due > 0) await stripe().applicationFees.createRefund(id, { amount: due }, { idempotencyKey: `fee-refund:${id}:${fee.amount_refunded}` })
}
