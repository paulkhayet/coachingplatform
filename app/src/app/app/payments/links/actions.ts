'use server'

import { revalidatePath } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { offers } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { parseDollars } from '@/lib/booking/money'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { MOST_CENTS, NOT_YOURS, myOffer, seller, tooMany } from '../offers'

// Payment links (D-173). Only the server can write them, so each of these checks who's asking first.

export interface LinkState { errors?: FieldErrors; message?: string; /** Saved, and when. */ ok?: number }

const PRICE = 'Enter an amount from $0.50 to $50,000, like 120'
const schema = z.object({
  title: z.string().trim().min(1, 'Say what it’s for').max(80, 'Use at most 80 characters'),
  price: z.string().transform((s) => parseDollars(s) ?? Number.NaN).pipe(z.number(PRICE).min(50, PRICE).max(MOST_CENTS, PRICE)),
  description: z.string().trim().transform((s) => s.replaceAll('\r\n', '\n')).pipe(z.string().max(1000, 'Use at most 1,000 characters')),
})

/** Makes a payment link, or with an `id` changes one. What people have paid already stays as it was. */
export async function saveLink(id: string | null, _prev: LinkState, formData: FormData): Promise<LinkState> {
  const workspace = await seller()
  if (!workspace) return { message: NOT_YOURS }
  const { user, business } = workspace
  const parsed = schema.safeParse(Object.fromEntries(['title', 'price', 'description'].map((n) => [n, String(formData.get(n) ?? '')])))
  if (!parsed.success) return { errors: fieldErrors(parsed.error) }
  const { title, price: priceCents, description } = parsed.data
  const data = { title, priceCents, description: description || null }
  const db = adminDb()
  if (id) {
    const found = await myOffer(id)
    if (!found || found.offer.sessions) return { message: 'This link isn’t here any more. Refresh the page.' }
    await db.update(offers).set(data).where(eq(offers.id, found.offer.id))
  } else {
    const { limits, personal } = await workspacePlan(business.id)
    if (!limits.selling) return { message: upgradeMessage('selling', personal) }
    if (await tooMany(business.id)) return { message: 'You have as many packages and payment links as an account can have. Delete some you don’t use.' }
    await db.insert(offers).values({ ...data, businessId: business.id, createdBy: user.id })
  }
  revalidatePath('/app/payments', 'layout')
  return { ok: Date.now() }
}
