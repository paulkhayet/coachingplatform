import 'server-only'
import { and, desc, eq, inArray, ne } from 'drizzle-orm'
import type Stripe from 'stripe'
import { adminDb } from '@/db/server'
import { businesses, invoices, profiles, type InvoiceLine } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { KEEPS_FAILING, report } from '@/lib/report'
import { senderMark } from '@/lib/sender-mark'
import { stripe } from '@/lib/stripe/server'
import type { Exec } from './client-links'
import { invoiceEmail, invoicePaidEmail } from './emails'
import { lineCents, lineText, totalOf } from './invoice-lines'
import { formatCents } from './money'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import { paymentAccount } from './server'

// Invoices (D-174): a bill for one person, made on the business's own Stripe account and paid on Stripe's page. Stripe has the
// last word on whether it's paid. It tells us, and anything still open is checked again when the business looks at the list.

export type Invoice = typeof invoices.$inferSelect

/** Stripe's own words for one that's been made. */
const STATUSES = ['open', 'paid', 'void', 'uncollectible'] as const

const key = () => {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'invoices') : null
}
/** A lasting link to it. Stripe's own links stop working after a while, so this one looks up the current one. */
export function invoiceUrl(id: string) {
  const k = key()
  return k ? `${siteUrl}/o/invoice/${manageToken(id, k)}` : undefined
}
export function invoiceIdFromToken(token: string) {
  const k = key()
  return k ? verifyManageToken(token, k) : null
}

export const invoicesFor = (businessId: string) => adminDb().select().from(invoices).where(and(eq(invoices.businessId, businessId), ne(invoices.status, 'draft'))).orderBy(desc(invoices.createdAt)).limit(200)

export async function invoiceById(id: string): Promise<Invoice | null> {
  const [found] = await adminDb().select().from(invoices).where(and(eq(invoices.id, id), ne(invoices.status, 'draft'))).limit(1)
  return found ?? null
}

export const isOverdue = (i: Pick<Invoice, 'status' | 'dueAt'>, now = new Date()) => i.status === 'open' && i.dueAt <= now

/**
 * Makes the invoice in Stripe, ready to pay. Nothing is kept here if Stripe refuses it. Stripe doesn't email it or chase it:
 * we send it ourselves, so it looks like the business's other emails.
 */
export async function makeInvoice(businessId: string, createdBy: string, to: { name: string; email: string }, about: { lines: InvoiceLine[]; note: string | null; dueInDays: number }): Promise<{ ok: true; id: string } | { ok: false; reason: 'unready' }> {
  const account = await paymentAccount(businessId)
  if (!account) return { ok: false, reason: 'unready' }
  const db = adminDb()
  const [{ id }] = await db.insert(invoices).values({
    businessId, createdBy, clientName: to.name, clientEmail: to.email, lines: about.lines, totalCents: totalOf(about.lines), note: about.note,
    dueAt: new Date(Date.now() + about.dueInDays * 86_400_000), stripeAccountId: account,
  }).returning({ id: invoices.id })
  const on = { stripeAccount: account }
  let draft: string | undefined
  try {
    // Someone they've billed before keeps one customer in Stripe.
    const known = await stripe().customers.list({ email: to.email, limit: 1 }, on)
    const customer = known.data[0]?.id ?? (await stripe().customers.create({ name: to.name, email: to.email }, { ...on, idempotencyKey: `invoice-customer:${id}` })).id
    const made = await stripe().invoices.create({
      customer, collection_method: 'send_invoice', days_until_due: about.dueInDays, currency: 'usd', auto_advance: false, pending_invoice_items_behavior: 'exclude', metadata: { invoice_id: id }, ...(about.note ? { description: about.note } : {}),
    }, { ...on, idempotencyKey: `invoice:${id}` })
    draft = made.id
    // One at a time, so they're listed in the order they were typed.
    for (const [i, line] of about.lines.entries()) {
      await stripe().invoiceItems.create({ customer, invoice: made.id, currency: 'usd', amount: lineCents(line), description: lineText(line) }, { ...on, idempotencyKey: `invoice-line:${id}:${i}` })
    }
    const ready = await stripe().invoices.finalizeInvoice(made.id!, { auto_advance: false }, on)
    draft = undefined
    await db.update(invoices).set({ status: 'open', stripeInvoiceId: ready.id, number: ready.number, ...(ready.due_date ? { dueAt: new Date(ready.due_date * 1000) } : {}) }).where(eq(invoices.id, id))
    return { ok: true, id }
  } catch (error) {
    await db.delete(invoices).where(and(eq(invoices.id, id), eq(invoices.status, 'draft')))
    if (draft) await stripe().invoices.del(draft, {}, on).catch(() => {})
    throw error
  }
}

/** Emails it to whoever it's for. `from` is whoever sent it, and gets the replies. */
export async function sendInvoice(invoice: Invoice, from: { fullName: string; email: string }): Promise<boolean> {
  const url = invoiceUrl(invoice.id)
  const [business] = await adminDb().select({ id: businesses.id, name: businesses.name, kind: businesses.kind, logoPath: businesses.logoPath, brandColor: businesses.brandColor, timezone: businesses.timezone, photoPath: profiles.avatarPath }).from(businesses)
    .leftJoin(profiles, and(eq(businesses.kind, 'personal'), eq(profiles.id, businesses.createdBy))).where(eq(businesses.id, invoice.businessId)).limit(1)
  if (!url || !business) return false
  const { limits } = await workspacePlan(business.id)
  return sendEmail(invoice.clientEmail, invoiceEmail({
    guestName: invoice.clientName, hostName: from.fullName, businessName: business.name, number: invoice.number, lines: invoice.lines.map((l) => [lineText(l), formatCents(lineCents(l))]), total: formatCents(invoice.totalCents), due: dueText(invoice.dueAt, business.timezone), overdue: isOverdue(invoice), note: invoice.note, url,
    ...senderMark(business), color: limits.brandColor ? business.brandColor : null, hideBranding: limits.hideBranding,
  }), { replyTo: from.email, idempotencyKey: `invoice:${invoice.id}:${Date.now()}` })
}

export const dueText = (at: Date, timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, month: 'long', day: 'numeric', year: 'numeric' }).format(at)

/**
 * Takes on what Stripe says about an invoice, from its message or from asking. Gives back the invoice's id only when this is
 * what made it paid, so the business hears about it once. No network calls, so it's safe inside a transaction.
 */
export async function applyInvoice(said: Pick<Stripe.Invoice, 'id' | 'status' | 'status_transitions'>, account: string, db: Exec = adminDb()): Promise<string | null> {
  const status = STATUSES.find((s) => s === said.status)
  if (!said.id || !status) return null
  const paidAt = status === 'paid' ? new Date((said.status_transitions?.paid_at ?? Date.now() / 1000) * 1000) : null
  const [changed] = await db.update(invoices).set({ status, paidAt })
    .where(and(eq(invoices.stripeInvoiceId, said.id), eq(invoices.stripeAccountId, account), ne(invoices.status, status))).returning({ id: invoices.id })
  return changed && status === 'paid' ? changed.id : null
}

/** Tells whoever sent it that it's been paid. */
export async function afterInvoicePaid(id: string) {
  const [r] = await adminDb().select({ invoice: invoices, name: profiles.fullName, email: profiles.email }).from(invoices).innerJoin(profiles, eq(profiles.id, invoices.createdBy)).where(eq(invoices.id, id)).limit(1)
  if (!r?.email) return
  await sendEmail(r.email, invoicePaidEmail({ guestName: r.invoice.clientName, guestEmail: r.invoice.clientEmail, number: r.invoice.number, total: formatCents(r.invoice.totalCents), url: `${siteUrl}/app/payments/invoices` }), { replyTo: r.invoice.clientEmail, idempotencyKey: `invoice-paid:${id}` })
}

/** Asks Stripe about one, in case its message never came. */
export async function checkInvoice(invoice: Pick<Invoice, 'stripeInvoiceId' | 'stripeAccountId'>) {
  const said = await stripe().invoices.retrieve(invoice.stripeInvoiceId!, {}, { stripeAccount: invoice.stripeAccountId })
  const paid = await applyInvoice(said, invoice.stripeAccountId)
  if (paid) await afterInvoicePaid(paid)
  return said
}

/** The same for a business's latest ones that are still open, before it looks at them. One that can't be checked shows as it was. */
export async function checkOpenInvoices(businessId: string) {
  const account = await paymentAccount(businessId)
  if (!account) return
  const open = await adminDb().select().from(invoices).where(and(eq(invoices.businessId, businessId), eq(invoices.stripeAccountId, account), inArray(invoices.status, ['open', 'uncollectible']))).orderBy(desc(invoices.createdAt)).limit(20)
  const checks = await Promise.allSettled(open.map(checkInvoice))
  const failed = checks.find((c) => c.status === 'rejected')
  if (failed) report('Checking invoices failed', failed.reason instanceof Error ? failed.reason.message : 'unknown error', KEEPS_FAILING)
}

/** Cancels it for good, or says it was paid some other way. */
export async function closeInvoice(invoice: Invoice, how: 'void' | 'paid') {
  const on = { stripeAccount: invoice.stripeAccountId }
  const said = how === 'void' ? await stripe().invoices.voidInvoice(invoice.stripeInvoiceId!, {}, on) : await stripe().invoices.pay(invoice.stripeInvoiceId!, { paid_out_of_band: true }, on)
  await applyInvoice(said, invoice.stripeAccountId)
}
