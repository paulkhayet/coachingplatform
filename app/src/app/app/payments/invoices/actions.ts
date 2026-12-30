'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { DUE_IN, readLines } from '@/lib/booking/invoice-lines'
import { checkInvoice, closeInvoice, invoiceById, makeInvoice, sendInvoice, type Invoice } from '@/lib/booking/invoices'
import { allow } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { NOT_YOURS, seller } from '../offers'

// Invoices (D-174). Only the server can write them, so each of these checks who's asking first.

const PATH = '/app/payments/invoices'
const BUSY = 'You’ve sent a lot of invoices today. Please try again tomorrow.'
const STRIPE_DOWN = 'Stripe didn’t answer, so nothing changed. Please try again in a moment.'

export interface InvoiceState { errors?: FieldErrors; message?: string }

const schema = z.object({
  clientName: z.string().trim().min(1, 'Enter their name').max(120, 'Use at most 120 characters'),
  clientEmail: z.string().trim().toLowerCase().pipe(z.email('Enter an email address, like ada@example.com').max(254, 'That email address is too long')),
  due: z.string().transform(Number).pipe(z.literal(DUE_IN, 'Choose when it’s due')),
  note: z.string().trim().transform((s) => s.replaceAll('\r\n', '\n')).pipe(z.string().max(1000, 'Use at most 1,000 characters')),
})

const parse = (s: string) => { try { return JSON.parse(s) as unknown } catch { return null } }

/** Makes the invoice in Stripe and emails it. */
export async function createInvoice(_prev: InvoiceState, formData: FormData): Promise<InvoiceState> {
  const workspace = await seller()
  if (!workspace) return { message: NOT_YOURS }
  const { user, business } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.selling) return { message: upgradeMessage('selling', personal) }
  const parsed = schema.safeParse(Object.fromEntries(['clientName', 'clientEmail', 'due', 'note'].map((n) => [n, String(formData.get(n) ?? '')])))
  const read = readLines(parse(String(formData.get('lines') ?? '')))
  if (!parsed.success || 'problem' in read) return { errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...('problem' in read ? { lines: read.problem } : {}) } }
  if (!(await allow('invoicesPerPerson', user.id))) return { message: BUSY }
  const { clientName: name, clientEmail: email, due: dueInDays, note } = parsed.data
  let sent: boolean
  try {
    const made = await makeInvoice(business.id, user.id, { name, email }, { lines: read.lines, note: note || null, dueInDays })
    if (!made.ok) return { message: 'Connect Stripe in Settings first, so people can pay you.' }
    sent = await sendInvoice((await invoiceById(made.id))!, user)
  } catch (error) {
    report('Making an invoice failed', error)
    return { message: 'Stripe couldn’t make this invoice, so nothing was sent. Please try again in a moment.' }
  }
  revalidatePath('/app/payments', 'layout')
  redirect(`${PATH}?${sent ? 'sent' : 'made'}=1`)
}

export interface InvoiceDone { ok?: number; message?: string }

/** One of this business's invoices, if the signed-in person may change it. */
async function mine(id: string) {
  const workspace = await seller()
  const invoice = workspace && z.uuid().safeParse(id).success ? await invoiceById(id) : null
  return workspace && invoice?.businessId === workspace.business.id ? { ...workspace, invoice } : null
}

/** Checks with Stripe first, so nobody is asked twice for money they've sent. */
async function stillOpen(invoice: Invoice): Promise<string | null> {
  const said = await checkInvoice(invoice)
  revalidatePath('/app/payments', 'layout')
  return said.status === 'open' || said.status === 'uncollectible' ? null : said.status === 'paid' ? 'It’s just been paid.' : 'It’s already been cancelled.'
}

export async function sendAgain(id: string): Promise<InvoiceDone> {
  const found = await mine(id)
  if (!found) return { message: 'This invoice isn’t here any more. Refresh the page.' }
  try {
    const no = await stillOpen(found.invoice)
    if (no) return { message: no }
    if (!(await allow('invoicesPerPerson', found.user.id))) return { message: BUSY }
    return (await sendInvoice(found.invoice, found.user)) ? { ok: Date.now() } : { message: 'We couldn’t email it. Copy the link and send it yourself.' }
  } catch (error) {
    report('Sending an invoice again failed', error)
    return { message: STRIPE_DOWN }
  }
}

export async function endInvoice(id: string, how: 'void' | 'paid'): Promise<InvoiceDone> {
  const found = await mine(id)
  if (!found || (how !== 'void' && how !== 'paid')) return { message: 'This invoice isn’t here any more. Refresh the page.' }
  try {
    const no = await stillOpen(found.invoice)
    if (no) return { message: no }
    await closeInvoice(found.invoice, how)
    revalidatePath('/app/payments', 'layout')
    return { ok: Date.now() }
  } catch (error) {
    report('Changing an invoice failed', error)
    return { message: STRIPE_DOWN }
  }
}
