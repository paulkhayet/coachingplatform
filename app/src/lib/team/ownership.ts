import 'server-only'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { businesses, memberships, profiles } from '@/db/schema'

export interface Handover {
  businessId: string
  /** Memberships: the owner's, and whoever takes over. */
  from: string
  to: string
}

/**
 * Gives a business to someone on its team, who becomes its owner while the old one becomes an administrator (D-154). Null
 * when that can't be done: it's a personal account, `from` isn't the owner any more, or `to` has left. The business's row is
 * held while it happens, so two handovers can't cross.
 */
export async function handOver({ businessId, from, to }: Handover, db: AdminDb = adminDb()): Promise<{ email: string | null } | null> {
  if (from === to) return null
  return db.transaction(async (tx) => {
    const [business] = await tx.select({ kind: businesses.kind }).from(businesses).where(eq(businesses.id, businessId)).for('update')
    if (business?.kind !== 'business') return null
    const people = await tx.select({ id: memberships.id, role: memberships.role, email: profiles.email }).from(memberships)
      .leftJoin(profiles, eq(profiles.id, memberships.userId))
      .where(and(eq(memberships.businessId, businessId), inArray(memberships.id, [from, to]), eq(memberships.status, 'active')))
    const next = people.find((p) => p.id === to)
    if (people.find((p) => p.id === from)?.role !== 'owner' || !next || next.role === 'owner') return null
    // In this order, because the database won't let the last owner stop being one.
    await tx.update(memberships).set({ role: 'owner', financial: false }).where(eq(memberships.id, to))
    await tx.update(memberships).set({ role: 'admin', financial: false, title: sql`case when lower(${memberships.title}) = 'owner' then null else ${memberships.title} end` }).where(eq(memberships.id, from))
    return { email: next.email }
  })
}
