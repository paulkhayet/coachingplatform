'use server'

import { revalidatePath } from 'next/cache'
import { and, eq, notExists, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPages, offers, purchases } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { myOffer } from './offers'

export interface OfferState { ok?: number; message?: string }
const GONE = { message: 'This isn’t here any more. Refresh the page.' }

/** Turned off, nobody else can buy it. Whoever has keeps what they bought. */
export async function setOfferOn(id: string, on: boolean): Promise<OfferState> {
  const found = await myOffer(id)
  if (!found) return GONE
  if (on) {
    const { limits, personal } = await workspacePlan(found.business.id)
    if (!limits.selling) return { message: upgradeMessage('selling', personal) }
  }
  await adminDb().update(offers).set({ endedAt: on ? null : new Date() }).where(eq(offers.id, found.offer.id))
  revalidatePath('/app/payments', 'layout')
  return { ok: Date.now() }
}

/** Only one nobody has started to buy, so every payment always says what it was for. */
export async function deleteOffer(id: string): Promise<OfferState> {
  const found = await myOffer(id)
  if (!found) return GONE
  const gone = await adminDb().transaction(async (tx) => {
    const [row] = await tx.delete(offers).where(and(eq(offers.id, found.offer.id), notExists(tx.select({ one: sql`1` }).from(purchases).where(eq(purchases.offerId, offers.id))))).returning({ page: offers.bookingPageId })
    if (row?.page) await tx.delete(bookingPages).where(and(eq(bookingPages.id, row.page), bookingPages.forClientLink))
    return Boolean(row)
  })
  revalidatePath('/app/payments', 'layout')
  return gone ? { ok: Date.now() } : { message: 'Someone has paid for this, or started to, so it can only be turned off.' }
}
