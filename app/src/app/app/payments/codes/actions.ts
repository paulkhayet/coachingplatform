'use server'

import { revalidatePath } from 'next/cache'
import { and, eq, isNull, notExists, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { bookings, discountCodes, purchases } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { cleanCode } from '@/lib/booking/discounts'
import { parseDollars } from '@/lib/booking/money'
import { canSeePayments } from '@/lib/roles'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'
import { endOfDay, localDay } from '@/lib/zoned-time'

// Discount codes (D-171). Only the server can write them, so each of these checks who's asking first.

const PATH = '/app/payments/codes'
const MAX_CODES = 200

export interface CodeState { errors?: FieldErrors; message?: string; /** Saved, and when. */ ok?: number }

const USES = 'Use a whole number from 1 to 100,000, or leave it blank'
const schema = z.object({
  code: z.string().transform(cleanCode).pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{2,29}$/, 'Use 3 to 30 letters, numbers or dashes')),
  lastDay: z.union([z.literal('').transform(() => null), z.iso.date()], 'Choose a day'),
  maxUses: z.string().trim().transform((s) => (s === '' ? null : Number(s))).pipe(z.number(USES).int(USES).min(1, USES).max(100_000, USES).nullable()),
})

/** What it takes off, or what's wrong with that. */
function readOff(kind: string, typed: string): { percentOff: number | null; amountOffCents: number | null } | { problem: string } {
  if (kind === 'percent') {
    const percent = /^\d+$/.test(typed.trim()) ? Number(typed) : 0
    return percent >= 1 && percent <= 100 ? { percentOff: percent, amountOffCents: null } : { problem: 'Use a whole number from 1 to 100' }
  }
  const cents = parseDollars(typed) ?? 0
  return cents >= 1 && cents <= 1_000_000 ? { percentOff: null, amountOffCents: cents } : { problem: 'Enter an amount like 10 or 10.50, up to $10,000' }
}

const isTaken = (error: unknown) => ((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) === '23505'

/** The business, if the signed-in person looks after its payments. */
async function mine() {
  const workspace = await requireWorkspace()
  return canSeePayments(workspace.membership.role) ? workspace : null
}
const own = (id: string, businessId: string) => and(eq(discountCodes.id, id), eq(discountCodes.businessId, businessId))
const NOT_YOURS = 'You can’t change discount codes for this business.'

/** Makes a code, or with an `id` changes one. What has been bought with it already keeps the price it had. */
export async function saveCode(id: string | null, _prev: CodeState, formData: FormData): Promise<CodeState> {
  const workspace = await mine()
  if (!workspace || (id !== null && !z.uuid().safeParse(id).success)) return { message: NOT_YOURS }
  const { user, business } = workspace
  const text = (name: string) => String(formData.get(name) ?? '')
  const parsed = schema.safeParse({ code: text('code'), lastDay: text('lastDay'), maxUses: text('maxUses') })
  const off = readOff(text('kind'), text('off'))
  if (!parsed.success || 'problem' in off) return { errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...('problem' in off ? { off: off.problem } : {}) } }
  const { lastDay, ...rest } = parsed.data
  const data = { ...rest, ...off }
  const today = localDay(new Date(), business.timezone)
  const db = adminDb()
  const [before] = id ? await db.select().from(discountCodes).where(own(id, business.id)).limit(1) : []
  if (id && !before) return { message: 'This code isn’t here any more. Refresh the page.' }
  const endsAt = lastDay ? endOfDay(lastDay, business.timezone) : null
  if (lastDay && lastDay < today && endsAt?.getTime() !== before?.endsAt?.getTime()) return { errors: { lastDay: 'Choose today or a later day' } }
  try {
    if (before) {
      await db.update(discountCodes).set({ ...data, endsAt }).where(own(before.id, business.id))
    } else {
      const { limits, personal } = await workspacePlan(business.id)
      if (!limits.selling) return { message: upgradeMessage('selling', personal) }
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(discountCodes).where(eq(discountCodes.businessId, business.id))
      if (n >= MAX_CODES) return { message: `You can have up to ${MAX_CODES} codes. Delete some you don’t use.` }
      await db.insert(discountCodes).values({ ...data, endsAt, businessId: business.id, createdBy: user.id })
    }
  } catch (error) {
    if (isTaken(error)) return { errors: { code: 'You already have a code like this' } }
    throw error
  }
  revalidatePath(PATH)
  return { ok: Date.now() }
}

export async function setCodeOn(id: string, on: boolean): Promise<CodeState> {
  const workspace = await mine()
  if (!workspace || !z.uuid().safeParse(id).success) return { message: NOT_YOURS }
  if (on) {
    const { limits, personal } = await workspacePlan(workspace.business.id)
    if (!limits.selling) return { message: upgradeMessage('selling', personal) }
  }
  await adminDb().update(discountCodes).set({ endedAt: on ? null : new Date() }).where(and(own(id, workspace.business.id), on ? undefined : isNull(discountCodes.endedAt)))
  revalidatePath(PATH)
  return { ok: Date.now() }
}

/** Only one nobody has used, so what was bought always says which code it was. */
export async function deleteCode(id: string): Promise<CodeState> {
  const workspace = await mine()
  if (!workspace || !z.uuid().safeParse(id).success) return { message: NOT_YOURS }
  const db = adminDb()
  const [gone] = await db.delete(discountCodes).where(and(own(id, workspace.business.id), notExists(db.select({ one: sql`1` }).from(bookings).where(eq(bookings.discountCodeId, discountCodes.id))), notExists(db.select({ one: sql`1` }).from(purchases).where(eq(purchases.discountCodeId, discountCodes.id))))).returning({ id: discountCodes.id })
  revalidatePath(PATH)
  return gone ? { ok: Date.now() } : { message: 'Someone has used this code, so it can only be turned off.' }
}
