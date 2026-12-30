import 'server-only'
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookings, discountCodes, purchases } from '@/db/schema'
import { cleanCode } from './discounts'
import { holding } from './holds'

// Discount codes (D-171). How often one has been used is always counted from what was bought with it, so a payment nobody
// finished, or a booking that's cancelled and refunded, gives its use back.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]
export type DiscountCode = typeof discountCodes.$inferSelect

/** How many times each has been used, counting what's being paid for or waiting for the host. */
async function usesOf(ids: string[], db: Exec = adminDb(), now = new Date()): Promise<Map<string, number>> {
  const uses = new Map<string, number>()
  if (!ids.length) return uses
  const n = sql<number>`count(*)::int`
  const add = (rows: { id: string | null; n: number }[]) => { for (const r of rows) uses.set(r.id!, (uses.get(r.id!) ?? 0) + r.n) }
  add(await db.select({ id: bookings.discountCodeId, n }).from(bookings)
    // One that was cancelled too late for a refund is still used.
    .where(and(inArray(bookings.discountCodeId, ids), or(holding(now), and(eq(bookings.status, 'cancelled'), eq(bookings.paymentStatus, 'paid'))))).groupBy(bookings.discountCodeId))
  // Packages and payments (D-172).
  add(await db.select({ id: purchases.discountCodeId, n }).from(purchases)
    .where(and(inArray(purchases.discountCodeId, ids), or(eq(purchases.status, 'paid'), and(eq(purchases.status, 'pending'), gt(purchases.expiresAt, now))))).groupBy(purchases.discountCodeId))
  return uses
}

/** A business's codes, newest first. */
export async function codesFor(businessId: string) {
  const codes = await adminDb().select().from(discountCodes).where(eq(discountCodes.businessId, businessId)).orderBy(desc(discountCodes.createdAt))
  const used = await usesOf(codes.map((c) => c.id))
  return codes.map((c) => ({ ...c, used: used.get(c.id) ?? 0 }))
}

/** Whether there's any code someone could type, so nobody is asked for one that can't exist. */
export async function takesCodes(businessId: string, now = new Date()) {
  const [any] = await adminDb().select({ id: discountCodes.id }).from(discountCodes)
    .where(and(eq(discountCodes.businessId, businessId), isNull(discountCodes.endedAt), or(isNull(discountCodes.endsAt), gt(discountCodes.endsAt, now)))).limit(1)
  return Boolean(any)
}

/** What a code is called, for a booking made with it. */
export const codeName = async (id: string) => (await adminDb().select({ code: discountCodes.code }).from(discountCodes).where(eq(discountCodes.id, id)).limit(1))[0]?.code

const USED_UP = 'This code has been used as many times as it can be'

/** The code someone typed, or why they can't use it. */
export async function findCode(businessId: string, typed: string, now = new Date()): Promise<{ found: DiscountCode } | { problem: string }> {
  const [found] = await adminDb().select().from(discountCodes).where(and(eq(discountCodes.businessId, businessId), eq(discountCodes.code, cleanCode(typed)))).limit(1)
  if (!found) return { problem: 'We don’t know this code. Check the spelling, or leave it blank' }
  if (found.endedAt || (found.endsAt && found.endsAt <= now)) return { problem: 'This code has ended' }
  if (found.maxUses !== null && ((await usesOf([found.id], undefined, now)).get(found.id) ?? 0) >= found.maxUses) return { problem: USED_UP }
  return { found }
}

/** Someone else had the last use of it. */
export class CodeUsedUp extends Error {}

/**
 * Runs `save` if the code can still be used, and throws CodeUsedUp if not. Locking the code first makes whatever is bought
 * with it go one at a time, so its last use can't be used twice.
 */
export async function takeUse<T>(id: string, db: Exec, save: (db: Exec) => Promise<T>, now = new Date()): Promise<T> {
  return db.transaction(async (tx) => {
    const [code] = await tx.select().from(discountCodes).where(eq(discountCodes.id, id)).for('no key update')
    if (!code || code.endedAt || (code.endsAt && code.endsAt <= now)) throw new CodeUsedUp()
    if (code.maxUses !== null && ((await usesOf([id], tx, now)).get(id) ?? 0) >= code.maxUses) throw new CodeUsedUp()
    return save(tx)
  })
}
