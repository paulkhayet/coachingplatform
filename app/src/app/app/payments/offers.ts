import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { offers } from '@/db/schema'
import { offerById, type Offer } from '@/lib/booking/offers'
import { canSeePayments } from '@/lib/roles'
import { requireWorkspace, type Workspace } from '@/lib/workspace'

// What packages (D-172) and payment links (D-173) both check before anything is changed.

/** The most one of them can cost. */
export const MOST_CENTS = 5_000_000
const MOST_OFFERS = 200
export const NOT_YOURS = 'You can’t sell things for this business.'

/** The signed-in person, if they run payments here. */
export async function seller(): Promise<Workspace | null> {
  const workspace = await requireWorkspace()
  return canSeePayments(workspace.membership.role) ? workspace : null
}

/** Something this business sells, if the signed-in person may change it. */
export async function myOffer(id: string): Promise<(Workspace & { offer: Offer }) | null> {
  const workspace = await seller()
  const offer = workspace && z.uuid().safeParse(id).success ? await offerById(id) : null
  return workspace && offer?.businessId === workspace.business.id ? { ...workspace, offer } : null
}

export const tooMany = async (businessId: string) => (await adminDb().select({ n: sql<number>`count(*)::int` }).from(offers).where(eq(offers.businessId, businessId)))[0].n >= MOST_OFFERS
