import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { and, count, eq, exists, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, bookings, businesses, coachingClients, invitations, memberships } from '@/db/schema'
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
// hurt someone else (a team, families with credits, guests who have paid) has to be sorted out first. A team
// they only worked for keeps the bookings they hosted, without anything that says who they were (D-135).

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

export interface DeletionCheck {
  /** What they own, which goes with them. */
  owned: { id: string; name: string; kind: 'personal' | 'business'; membershipId: string }[]
  /** Teams they're on that belong to someone else, or were. They leave these. */
  elsewhere: { name: string; membershipId: string; active: boolean }[]
  /** Bookings still to come that they host, or that are at a business they own. These would be cancelled. */
  upcoming: number
  /** Why the account can't be deleted yet, for the person to read. Empty when it can. */
  blockers: string[]
}

const people = (n: number) => (n === 1 ? '1 other person' : `${n} other people`)

export async function checkDeletion(userId: string, db: Exec = adminDb(), now = new Date()): Promise<DeletionCheck> {
  const all = await db.select({ id: businesses.id, name: businesses.name, kind: businesses.kind, membershipId: memberships.id, role: memberships.role, status: memberships.status })
    .from(memberships).innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(eq(memberships.userId, userId)).orderBy(businesses.createdAt)
  const owned = all.filter((b) => b.role === 'owner').map(({ id, name, kind, membershipId }) => ({ id, name, kind, membershipId }))
  const elsewhere = all.filter((b) => b.role !== 'owner').map(({ name, membershipId, status }) => ({ name, membershipId, active: status === 'active' }))
  const ids = owned.map((b) => b.id)
  const name = (id: string) => owned.find((b) => b.id === id)?.name ?? 'your business'
  const theirs = or(inArray(bookings.businessId, ids), eq(bookings.hostUserId, userId))
  const soon = and(theirs, gt(bookings.endsAt, now))
  const n = count()

  // One at a time: a transaction has a single connection.
  const teams = await db.select({ id: memberships.businessId, n }).from(memberships)
    .where(and(inArray(memberships.businessId, ids), eq(memberships.status, 'active'), ne(memberships.userId, userId))).groupBy(memberships.businessId)
  // Skipped when they own nothing: it would have no values, and the pool needs every query to have one.
  const clients = !ids.length ? [] : await db.select({ id: coachingClients.businessId, n }).from(coachingClients).where(inArray(coachingClients.businessId, ids)).groupBy(coachingClients.businessId)
  const paid = await db.selectDistinct({ id: bookings.businessId }).from(bookings).where(and(soon, eq(bookings.status, 'confirmed'), eq(bookings.paymentStatus, 'paid')))
  const held = and(theirs, eq(bookings.status, 'pending_payment'), gt(bookings.holdExpiresAt, now))
  const [paying] = await db.select({ n }).from(bookings).where(and(held, eq(bookings.needsApproval, false)))
  // Someone whose request was accepted has up to a day to pay (D-105).
  const [accepted] = await db.select({ n }).from(bookings).where(and(held, eq(bookings.needsApproval, true), isNull(bookings.mainBookingId)))
  // Requests nobody has answered are declined with everything else.
  const [upcoming] = await db.select({ n }).from(bookings).where(and(soon, inArray(bookings.status, ['confirmed', 'requested']), isNull(bookings.places)))

  return {
    owned,
    elsewhere,
    upcoming: upcoming?.n ?? 0,
    blockers: [
      ...teams.map((t) => `${name(t.id)} still has ${people(t.n)} on the team. Remove them on its Team page first.`),
      ...clients.map((c) => `${name(c.id)} has client records that other people may still rely on. Email ${CONTACT_EMAIL} and we’ll close it with you.`),
      ...(paid.some((b) => ids.includes(b.id)) ? ['Guests have paid for bookings that are still to come. Cancel those first, so you can see that each refund went through.'] : []),
      ...all.filter((b) => b.role !== 'owner' && paid.some((p) => p.id === b.id)).map((b) => `Guests have paid for bookings you’re hosting for ${b.name}. Cancel those first, or ask its owner to remove you from the team, which lets them give your bookings to someone else.`),
      ...(paying?.n ? ['A guest is paying for a booking right now. Try again in half an hour.'] : []),
      ...(accepted?.n ? ['You accepted a booking that its guest still has to pay for. Cancel it in Bookings first.'] : []),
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
 * What someone hosted for a business that isn't theirs is part of its records, and the database would delete it
 * with them. It goes to a blank account instead: no name, no email address and no way to sign in, so the business
 * sees “Former member” (D-135).
 */
async function leaveRecords(userId: string, elsewhere: string[], db: Exec) {
  if (!elsewhere.length) return
  const kept = await db.select({ id: memberships.id }).from(memberships).where(and(inArray(memberships.id, elsewhere), or(
    exists(db.select({ id: bookings.id }).from(bookings).where(eq(bookings.hostMembershipId, memberships.id))),
    exists(db.select({ id: bookingPages.id }).from(bookingPages).where(eq(bookingPages.hostMembershipId, memberships.id))),
  )))
  if (!kept.length) return
  const ids = kept.map((m) => m.id)
  // Supabase Auth can't read an account whose tokens are null, so those are empty. A trigger adds its profile.
  const [blank] = await db.execute<{ id: string }>(sql`insert into auth.users
    (instance_id, id, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '{}', '{}', now(), now(), '', '', '', '') returning id`)
  await db.update(memberships).set({ userId: blank.id, status: 'inactive', title: null, specialties: [], maxClients: null }).where(inArray(memberships.id, ids))
  // Places in a group event follow their session's host by themselves (D-102).
  await db.update(bookings).set({ hostUserId: blank.id }).where(and(inArray(bookings.hostMembershipId, ids), eq(bookings.hostUserId, userId), isNull(bookings.sessionId)))
}

/**
 * Deletes an account for good. Call after checking it's really them. Each step can be repeated, and the
 * account itself goes last, so if something fails they can sign in and try again. Returns the problem, if any.
 */
export async function deleteAccount(user: { id: string; email: string; name: string }, storage: SupabaseClient['storage']): Promise<string | null> {
  const db = adminDb()
  const { owned, elsewhere, blockers } = await checkDeletion(user.id)
  if (blockers.length) return blockers[0]
  const ids = owned.map((b) => b.id)
  const others = elsewhere.map((b) => b.membershipId)
  try {
    for (const id of ids) await endBilling(id)
    // Close the booking pages and leave other people's teams, then cancel what's booked and tell the guests.
    if (ids.length) await db.update(bookingPages).set({ active: false }).where(inArray(bookingPages.businessId, ids))
    if (others.length) await db.update(memberships).set({ status: 'inactive' }).where(inArray(memberships.id, others))
    for (const { membershipId } of [...owned, ...elsewhere]) await releaseMember(membershipId)
    await deleteFiles(storage, PROFILE_PHOTOS, user.id)
    for (const id of ids) await deleteFiles(storage, BUSINESS_LOGOS, id)
    await disconnect(user.id)
    await disconnectZoom(user.id)

    await db.transaction(async (tx) => {
      // Holding these rows makes a new booking or team member wait, and then fail, so nothing can slip in.
      await tx.execute(sql`select 1 from auth.users where id = ${user.id} for update`)
      await tx.select({ id: businesses.id }).from(businesses).where(inArray(businesses.id, ids)).for('update')
      const last = await checkDeletion(user.id, tx)
      if (last.blockers.length) throw new NotDeleted(last.blockers[0])
      if (last.upcoming || last.owned.some((b) => !ids.includes(b.id)) || last.elsewhere.some((b) => b.active || !others.includes(b.membershipId))) throw new NotDeleted(TRY_AGAIN)
      if (ids.length) await tx.delete(businesses).where(inArray(businesses.id, ids))
      await leaveRecords(user.id, others, tx)
      // These have their email address on them.
      await tx.delete(invitations).where(eq(invitations.acceptedBy, user.id))
      // Nothing of anyone else's may go with them.
      const [left] = await tx.select({ n: count() }).from(bookings).where(eq(bookings.hostUserId, user.id))
      if (left?.n) throw new Error(`${left.n} bookings would have been deleted with their host`)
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
