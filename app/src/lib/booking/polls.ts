import 'server-only'
import { randomUUID } from 'node:crypto'
import { cache } from 'react'
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPages, bookings, businesses, polls, pollVotes, profiles, type Booking } from '@/db/schema'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { report } from '@/lib/report'
import { pollAnswerEmail } from './emails'
import { holding } from './holds'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import { answersText, canText, MAX_VOTERS, tally, type Vote } from './poll-votes'
import type { GuestBookingInput } from './schemas'
import { bookCall, clientLinkPage, timesToBook, type BookResult } from './server'

// Meeting polls (D-170): a host offers some times to several people, who say which of them they can make without an
// account, and then books the one that suits. A poll has its own row in `booking_pages`, like a client link, so the meeting
// it ends in works like any other booking: with several people coming it's a group event, and each has a place of their own.

type BookingPage = typeof bookingPages.$inferSelect

/** A key of its own, so a poll's link can't be used as another kind, or the other way round. */
function key() {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'meeting polls') : null
}
export function pollUrl(id: string) {
  const k = key()
  return k ? `${siteUrl}/p/${manageToken(id, k)}` : undefined
}
export function pollIdFromToken(token: string) {
  const k = key()
  return k ? verifyManageToken(token, k) : null
}

const find = () => adminDb().select({ poll: polls, page: bookingPages, timezone: businesses.timezone, businessName: businesses.name })
  .from(polls).innerJoin(bookingPages, eq(bookingPages.id, polls.bookingPageId)).innerJoin(businesses, eq(businesses.id, polls.businessId)).$dynamic()

export type Poll = Awaited<ReturnType<typeof find>>[number]['poll'] & { page: BookingPage; timezone: string; businessName: string; votes: PollVote[]; /** Its meeting, once it's booked. */ booking?: Pick<Booking, 'id' | 'startsAt' | 'endsAt'> }
export type PollVote = Vote & { timezone: string | null }

async function fill(found: Awaited<ReturnType<typeof find>>): Promise<Poll[]> {
  if (!found.length) return []
  const [votes, booked] = await Promise.all([
    adminDb().select().from(pollVotes).where(inArray(pollVotes.pollId, found.map((f) => f.poll.id))).orderBy(asc(pollVotes.createdAt), asc(pollVotes.id)),
    // The meeting itself, not each person's place at it.
    adminDb().select({ page: bookings.bookingPageId, id: bookings.id, startsAt: bookings.startsAt, endsAt: bookings.endsAt }).from(bookings)
      .where(and(inArray(bookings.bookingPageId, found.map((f) => f.page.id)), isNull(bookings.sessionId), isNull(bookings.mainBookingId), holding(new Date()))),
  ])
  return found.map(({ poll, ...f }) => ({
    ...poll, ...f,
    // Times can be taken out after people have answered.
    votes: votes.filter((v) => v.pollId === poll.id).map((v) => ({ id: v.id, name: v.guestName, email: v.guestEmail, timezone: v.guestTimezone, times: v.times.filter((t) => poll.times.includes(t)) })),
    booking: booked.find((b) => b.page === f.page.id),
  }))
}

export const pollById = async (id: string): Promise<Poll | null> => (await fill(await find().where(eq(polls.id, id)).limit(1)))[0] ?? null
/** The same, looked up once however many parts of a page ask for it. */
export const pollForPage = cache(pollById)
/** A business's polls, newest first. `host` leaves out the ones someone else hosts. */
export const pollsFor = async (businessId: string, host?: string): Promise<Poll[]> =>
  fill(await find().where(and(eq(polls.businessId, businessId), host ? eq(bookingPages.hostMembershipId, host) : undefined)).orderBy(desc(polls.createdAt)))

/** What a host decides about a poll. */
export interface PollDetails {
  times: string[]
  settings: Pick<BookingPage, 'title' | 'description' | 'durationMinutes' | 'locationType' | 'locationDetail'>
  /** The membership of whoever hosts it. */
  host: string
}

/** Makes a poll and its meeting's settings together. The caller checks who's asking, here and below. */
export async function makePoll(businessId: string, createdBy: string, { times, settings, host }: PollDetails): Promise<string> {
  return adminDb().transaction(async (tx) => {
    const [page] = await tx.insert(bookingPages).values({
      ...settings, businessId, hostMembershipId: host, active: true, unlisted: true, forClientLink: true, askNotes: false, minNoticeMinutes: 0,
      // Never seen: only the poll's link opens it.
      slug: `poll-${randomUUID().replaceAll('-', '')}`,
    }).returning({ id: bookingPages.id })
    const [poll] = await tx.insert(polls).values({ businessId, bookingPageId: page.id, times, createdBy }).returning({ id: polls.id })
    return poll.id
  })
}

export async function changePoll(poll: Pick<Poll, 'id' | 'page'>, { times, settings, host }: PollDetails) {
  await adminDb().transaction(async (tx) => {
    // It goes off when its host leaves, so choosing another brings it back.
    await tx.update(bookingPages).set({ ...settings, hostMembershipId: host, active: true, updatedAt: new Date() }).where(and(eq(bookingPages.id, poll.page.id), bookingPages.forClientLink))
    await tx.update(polls).set({ times }).where(eq(polls.id, poll.id))
  })
}

/** Deletes a poll and everything people answered. A booking that was made with it and cancelled stays. */
export const deletePoll = (poll: Pick<Poll, 'page'>) => adminDb().delete(bookingPages).where(and(eq(bookingPages.id, poll.page.id), bookingPages.forClientLink))

/** When a host is free for a meeting this long: in their usual hours, and at any other time. For picking what to offer, so nothing is saved yet. */
export async function freeTimes(host: string, minutes: number, now = new Date()) {
  const page = { ...BLANK, hostMembershipId: host, durationMinutes: minutes } as BookingPage
  const [usual, any] = await Promise.all([timesToBook(page, undefined, now), timesToBook(page, undefined, now, true)])
  return { usual: usual.starts, any: any.starts, unavailable: any.calendarUnavailable }
}
/** An event type that nothing is known about yet. Its id belongs to nobody, so no bookings count against it. */
const BLANK: Partial<BookingPage> = { id: '00000000-0000-0000-0000-000000000000', needsEveryone: false, guestPicks: false, lengths: [], hours: null, openTimes: null, places: null, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, maxPerDay: null, maxPerWeek: null, maxPerMonth: null, minNoticeMinutes: 0, windowDays: 60, bookableUntil: null, priceCents: null }

/**
 * Which of a poll's times could still be booked. Ones that have passed or that its host is busy for by now can't. When their
 * calendar can't be read we don't know, so people can still answer: booking one checks again.
 */
export async function stillOpen(poll: Pick<Poll, 'times' | 'page'>, now = new Date()): Promise<Set<string>> {
  const coming = poll.times.filter((t) => Date.parse(t) > now.getTime())
  if (!coming.length || !poll.page.hostMembershipId) return new Set()
  const free = await timesToBook({ ...poll.page, places: null }, undefined, now, true)
  if (free.calendarUnavailable) return new Set(coming)
  const starts = new Set(free.starts.map((s) => s.toISOString()))
  return new Set(coming.filter((t) => starts.has(t)))
}

export type VoteResult = { ok: true; id: string } | { ok: false; reason: 'full' | 'email' | 'gone' }

/**
 * Saves what someone can make, and tells the host when it's somebody new. `mine` is the answer this browser gave before.
 * Without it, answering again with the same email address changes that answer.
 */
export async function vote(poll: Poll, guest: { name: string; email: string; timezone: string }, times: string[], mine?: string): Promise<VoteResult> {
  const own = { guestName: guest.name, guestEmail: guest.email, guestTimezone: guest.timezone || null, times }
  const result = await adminDb().transaction(async (tx) => {
    // One at a time, so the last place can't go to two people.
    const [row] = await tx.select({ id: polls.id }).from(polls).where(eq(polls.id, poll.id)).for('update')
    if (!row) return { ok: false as const, reason: 'gone' as const }
    const all = await tx.select({ id: pollVotes.id, email: pollVotes.guestEmail }).from(pollVotes).where(eq(pollVotes.pollId, poll.id))
    const same = all.find((v) => v.email === guest.email)
    const before = all.find((v) => v.id === mine) ?? same
    // They've typed the address of somebody else who has answered.
    if (before && same && before !== same) return { ok: false as const, reason: 'email' as const }
    if (before) {
      await tx.update(pollVotes).set({ ...own, updatedAt: new Date() }).where(eq(pollVotes.id, before.id))
      return { ok: true as const, id: before.id, isNew: false }
    }
    if (all.length >= MAX_VOTERS) return { ok: false as const, reason: 'full' as const }
    const [made] = await tx.insert(pollVotes).values({ ...own, pollId: poll.id }).returning({ id: pollVotes.id })
    return { ok: true as const, id: made.id, isNew: true }
  })
  if (!result.ok) return result
  if (result.isNew) await tellHost(poll.id, result.id).catch((error) => report('Telling a host about a poll answer failed', error))
  return { ok: true, id: result.id }
}

/** Whoever made the poll hears about each new answer, or its host if they've gone. */
async function tellHost(pollId: string, voteId: string) {
  const poll = await pollById(pollId)
  const answer = poll?.votes.find((v) => v.id === voteId)
  if (!poll || !answer) return
  const [maker] = poll.createdBy ? await adminDb().select({ email: profiles.email }).from(profiles).where(eq(profiles.id, poll.createdBy)).limit(1) : []
  const to = maker?.email ?? (await clientLinkPage(poll))?.hostEmail
  if (!to) return
  const say = (start: string) => new Intl.DateTimeFormat('en-US', { timeZone: poll.timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(start))
  const best = tally(poll.times, poll.votes).find((t) => t.best)
  await sendEmail(to, pollAnswerEmail({
    guestName: answer.name, guestEmail: answer.email, title: poll.page.title, times: answer.times.map(say), answers: answersText(poll.votes.length),
    best: best && poll.votes.length > 1 ? `${say(best.start)} (${canText(best.can.length, poll.votes.length).toLowerCase()})` : undefined, url: `${siteUrl}/app/booking-pages/polls/${poll.id}`,
  }), { replyTo: answer.email, idempotencyKey: `poll-answer:${voteId}` })
}

/** Long enough for everyone's booking and emails. After that, a poll with no booking wasn't booked. */
const BOOKING_MS = 5 * 60_000
/** How many people are booked at once, after the first. */
const TOGETHER = 5

export type BookPollResult = { ok: true; /** People who couldn't be added. */ missed: string[] } | { ok: false; reason: Extract<BookResult, { ok: false }>['reason'] | 'booked' | 'nobody' | 'host' }

/**
 * Books one of a poll's times with the people chosen. The first person's booking takes the time, with every check a booking
 * has, and nothing is booked if it can't. The rest then join it, each with their own confirmation and link to cancel.
 */
export async function bookPoll(poll: Poll, start: string, voteIds: string[], userId: string, now = new Date()): Promise<BookPollResult> {
  const people = poll.votes.filter((v) => voteIds.includes(v.id))
  if (!people.length || !poll.times.includes(start)) return { ok: false, reason: 'nobody' }
  if (poll.booking) return { ok: false, reason: 'booked' }
  const db = adminDb()
  const [mine] = await db.update(polls).set({ bookedAt: now }).where(and(eq(polls.id, poll.id), or(isNull(polls.bookedAt), lt(polls.bookedAt, new Date(now.getTime() - BOOKING_MS))))).returning({ id: polls.id })
  if (!mine) return { ok: false, reason: 'booked' }
  // The page can have been open since before it was booked.
  if ((await pollById(poll.id))?.booking) {
    await db.update(polls).set({ bookedAt: null }).where(eq(polls.id, poll.id))
    return { ok: false, reason: 'booked' }
  }
  const setPlaces = (places: number | null) => db.update(bookingPages).set({ places, updatedAt: sql`now()` }).where(eq(bookingPages.id, poll.page.id))
  const again = async () => {
    await setPlaces(null)
    await db.update(polls).set({ bookedAt: null }).where(eq(polls.id, poll.id))
  }
  const missed: string[] = []
  let booked = false
  try {
    const places = people.length > 1 ? people.length : null
    await setPlaces(places)
    const pub = await clientLinkPage(poll)
    if (!pub) {
      await again()
      return { ok: false, reason: 'host' }
    }
    // The host hears once, with everyone on it.
    const book = (v: PollVote, together?: 'more' | 'last') => bookCall(pub, { start, name: v.name, email: v.email, phone: '', notes: '', timezone: v.timezone ?? '', website: '' } satisfies GuestBookingInput, { answers: [], addedBy: { userId, anyHours: true, together } }, now)
    const [first, ...rest] = people
    const got = await book(first, rest.length ? 'more' : undefined)
    if (!got.ok) {
      await again()
      return got
    }
    booked = true
    const add = async (v: PollVote, together: 'more' | 'last') => {
      try {
        if (!(await book(v, together)).ok) missed.push(v.name)
      } catch (error) {
        report('Adding someone to a poll’s meeting failed', error)
        missed.push(v.name)
      }
    }
    const last = rest.pop()
    for (let i = 0; i < rest.length; i += TOGETHER) await Promise.all(rest.slice(i, i + TOGETHER).map((v) => add(v, 'more')))
    if (last) await add(last, 'last')
  } catch (error) {
    if (!booked) await again()
    throw error
  }
  // If the meeting is cancelled later, another time can be booked.
  await db.update(polls).set({ bookedAt: null }).where(eq(polls.id, poll.id))
  return { ok: true, missed }
}
