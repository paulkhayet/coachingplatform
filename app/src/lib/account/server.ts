import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { and, count, eq, gt, inArray, isNull, ne, notInArray, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, bookings, businesses, coachingClients, memberships } from '@/db/schema'
import { endBilling } from '@/lib/billing/server'
import { accountDeletedEmail } from '@/lib/booking/emails'
import { releaseMember } from '@/lib/booking/server'
import { BUSINESS_LOGOS } from '@/lib/business-logo'
import { sendEmail } from '@/lib/email/server'
import { disconnect } from '@/lib/google/server'
import { PROFILE_PHOTOS } from '@/lib/profile-photo'
import { CONTACT_EMAIL } from '@/lib/site'
import { disconnectZoom } from '@/lib/zoom/server'

// D-084: someone deletes their own account, and every account and business they own with it. Whatever could
// hurt someone else (a team, families with credits, guests who have paid) has to be sorted out first.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

export interface DeletionCheck {
  /** What they own, which goes with them. */
  owned: { id: string; name: string; kind: 'personal' | 'business'; membershipId: string }[]
  /** Bookings still to come, which would be cancelled. */
  upcoming: number
  /** Why the account can't be deleted yet, for the person to read. Empty when it can. */
  blockers: string[]
}

const people = (n: number) => (n === 1 ? '1 other person' : `${n} other people`)

export async function checkDeletion(userId: string, db: Exec = adminDb(), now = new Date()): Promise<DeletionCheck> {
  const owned = await db.select({ id: businesses.id, name: businesses.name, kind: businesses.kind, membershipId: memberships.id })
    .from(memberships).innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.userId, userId), eq(memberships.role, 'owner'))).orderBy(businesses.createdAt)
  const ids = owned.map((b) => b.id)
  const name = (id: string) => owned.find((b) => b.id === id)?.name ?? 'your business'
  const soon = and(inArray(bookings.businessId, ids), gt(bookings.endsAt, now))
  const n = count()

  // One at a time: a transaction has a single connection.
  const teams = await db.select({ id: memberships.businessId, n }).from(memberships)
    .where(and(inArray(memberships.businessId, ids), eq(memberships.status, 'active'), ne(memberships.userId, userId))).groupBy(memberships.businessId)
  // Skipped when they own nothing: it would have no values, and the pool needs every query to have one.
  const clients = !ids.length ? [] : await db.select({ id: coachingClients.businessId, n }).from(coachingClients).where(inArray(coachingClients.businessId, ids)).groupBy(coachingClients.businessId)
  const [paid] = await db.select({ n }).from(bookings).where(and(soon, eq(bookings.status, 'confirmed'), eq(bookings.paymentStatus, 'paid')))
  const held = and(inArray(bookings.businessId, ids), eq(bookings.status, 'pending_payment'), gt(bookings.holdExpiresAt, now))
  const [paying] = await db.select({ n }).from(bookings).where(and(held, eq(bookings.needsApproval, false)))
  // Someone whose request was accepted has up to a day to pay (D-105).
  const [accepted] = await db.select({ n }).from(bookings).where(and(held, eq(bookings.needsApproval, true), isNull(bookings.mainBookingId)))
  // Requests nobody has answered are declined with everything else.
  const [upcoming] = await db.select({ n }).from(bookings).where(and(soon, inArray(bookings.status, ['confirmed', 'requested']), isNull(bookings.places)))
  // These are part of someone else's records, and the database would delete them with their host.
  const [elsewhere] = await db.select({ n }).from(bookings).where(and(eq(bookings.hostUserId, userId), notInArray(bookings.businessId, ids)))

  return {
    owned,
    upcoming: upcoming?.n ?? 0,
    blockers: [
      ...teams.map((t) => `${name(t.id)} still has ${people(t.n)} on the team. Remove them on its Team page first.`),
      ...clients.map((c) => `${name(c.id)} has client records that other people may still rely on. Email ${CONTACT_EMAIL} and we’ll close it with you.`),
      ...(paid?.n ? ['Guests have paid for bookings that are still to come. Cancel those first, so you can see that each refund went through.'] : []),
      ...(paying?.n ? ['A guest is paying for a booking right now. Try again in half an hour.'] : []),
      ...(accepted?.n ? ['You accepted a booking that its guest still has to pay for. Cancel it in Bookings first.'] : []),
      ...(elsewhere?.n ? [`You’ve hosted bookings for a business you don’t own, and they’re part of its records. Email ${CONTACT_EMAIL} and we’ll sort it out with you.`] : []),
    ],
  }
}

const TRY_AGAIN = 'We couldn’t finish deleting your account, so it’s still here. Try again in a moment.'

class NotDeleted extends Error {}

/** Everything someone uploaded. Storage only deletes files through its API, as the person who owns them. */
async function deleteFiles(storage: SupabaseClient['storage'], bucket: string, folder: string) {
  const files = storage.from(bucket)
  const { data, error } = await files.list(folder)
  if (error) throw error
  if (!data.length) return
  const { error: failed } = await files.remove(data.map((file) => `${folder}/${file.name}`))
  if (failed) throw failed
}

/**
 * Deletes an account for good. Call after checking it's really them. Each step can be repeated, and the
 * account itself goes last, so if something fails they can sign in and try again. Returns the problem, if any.
 */
export async function deleteAccount(user: { id: string; email: string; name: string }, storage: SupabaseClient['storage']): Promise<string | null> {
  const db = adminDb()
  const { owned, blockers } = await checkDeletion(user.id)
  if (blockers.length) return blockers[0]
  const ids = owned.map((b) => b.id)
  try {
    for (const id of ids) await endBilling(id)
    // Close the booking pages, then cancel what's booked and tell the guests.
    await db.update(bookingPages).set({ active: false }).where(inArray(bookingPages.businessId, ids))
    for (const { membershipId } of owned) await releaseMember(membershipId)
    await deleteFiles(storage, PROFILE_PHOTOS, user.id)
    for (const id of ids) await deleteFiles(storage, BUSINESS_LOGOS, id)
    await disconnect(user.id)
    await disconnectZoom(user.id)

    await db.transaction(async (tx) => {
      // Holding these rows makes a new booking or team member wait, and then fail, so nothing can slip in.
      await tx.select({ id: businesses.id }).from(businesses).where(inArray(businesses.id, ids)).for('update')
      const last = await checkDeletion(user.id, tx)
      if (last.blockers.length) throw new NotDeleted(last.blockers[0])
      if (last.upcoming || last.owned.some((b) => !ids.includes(b.id))) throw new NotDeleted(TRY_AGAIN)
      await tx.delete(businesses).where(inArray(businesses.id, ids))
      await tx.execute(sql`delete from auth.users where id = ${user.id}`)
    })
  } catch (error) {
    if (error instanceof NotDeleted) return error.message
    console.error(`Deleting account ${user.id} failed`, error)
    return TRY_AGAIN
  }
  await sendEmail(user.email, accountDeletedEmail({ name: user.name }), { idempotencyKey: `account-deleted:${user.id}` })
  return null
}
