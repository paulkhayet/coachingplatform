import 'server-only'
import { randomUUID } from 'node:crypto'
import { cache } from 'react'
import { type SQL, and, between, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, not, or, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import {
  availabilityDateHours,
  availabilityLimits,
  availabilitySchedules,
  availabilityTimeOff,
  bookingEmails,
  bookingPageHosts,
  bookingPages,
  bookings,
  businesses,
  emailStops,
  membershipAvailability,
  memberships,
  oldBusinessLinks,
  oldPageLinks,
  profiles,
  unsentEmails,
  type Booking,
  type WeeklyWindow,
  type BookingAnswer,
  type BookingPage,
  zoomConnections,
  oldFormLinks,
  oldGroupLinks,
  routingForms,
  teamGroups,
} from '@/db/schema'
import { siteUrl } from '@/lib/env'
import { EMAIL_SENDER } from '@/lib/site'
import { feeCents } from '@/lib/billing/plans'
import { onPaidPlan, workspacePlan } from '@/lib/billing/server'
import { senderMark } from '@/lib/sender-mark'
import { isTimeZone } from '@/lib/time-zones'
import { SLUG_PATTERN } from '@/lib/validation'
import { daysNear, fullTimes, hasLimit, type Most } from './limits'
import { DEFAULT_WEEKLY_HOURS, bookableStarts, hoursForBusiness, intersect, merge, parseDateHours, parseWeeklyHours, roundTheClock, subtract, type Interval } from '@/lib/slots'
import { CalendarDisconnected, busyTimesOf, createEvent, deleteEvent, spotFor, spotOf, updateEvent, type Spot } from '@/lib/calendars'
import { accountsOf, hasActive } from '@/lib/calendars/accounts'
import { PROVIDER_NAMES } from '@/lib/calendars/names'
import { getStripeAccount } from '@/lib/stripe/connect'
import { stripe } from '@/lib/stripe/server'
import { deliverEmail, isEmailConfigured, sendEmail } from '@/lib/email/server'
import { bookingState } from '@/lib/email/unsent'
import { KEEPS_FAILING, report } from '@/lib/report'
import { tellSoftware } from '@/lib/webhooks/server'
import { createZoomMeeting, deleteZoomMeeting, getZoomConnection, updateZoomMeeting } from '@/lib/zoom/server'
import { calendarAttachment, calendarFile, type CalendarAttachment, type CalendarEntry, type CalendarMethod } from './calendar-file'
import { holding, lapsed } from './holds'
import { bestFirst, fairestFirst, personKey, placeOf, splitHosts, teamsOf, whoHosts, type PageHost, type Person, type Place } from './hosting'
import { parseOpenTimes } from './open-times'
import { parseLengths } from './lengths'
import { bookingPath } from './links'
import type { Measuring } from './measure'
import { NO_MEET_LINK, NO_ZOOM_LINK, READY_MADE_NOTE, cancelOnlyFor, changeLabel, guestMeetingDetail, hostSendsLink, makesOwnLink } from './meeting'
import { formatAnswer } from './questions'
import { answerBy, deriveKey, formatCents, guestCanChange, manageToken, payBy, refundOnCancel, verifyManageToken } from './policy'
import { DEFAULT_REMINDERS } from './reminders'
import { parseAutoEmail } from './auto-emails'
import { type CallDetails, type EmailMessage, automaticEmail, guestCancelled, guestConfirmation, guestMeetingLink, guestNewHost, guestPayNow, guestReminder, guestRequestClosed, guestRequested, guestRescheduled, hostGaveAway, hostGuestChange, hostHandedOver, hostLeftBooking, hostMeetingLink, hostNewBooking, hostRequest, hostRequestClosed, invitedEmail } from './emails'
import { CodeUsedUp, takeUse, type DiscountCode } from './discount-codes'
import { afterDiscount, offText } from './discounts'
import { CHECKOUT_MINUTES, SLOW_PAYMENTS } from '@/lib/payments'
import { NoSessionsLeft, clientLink, clientLinkUrl, isOver, takeSession } from './client-links'
import { PAGE_SLUG_PATTERN, type GuestBookingInput } from './schemas'
import { MAX_LOOKAHEAD_DAYS } from './when'

// Public booking (D-049, D-056). Guests have no account, so these run with the server's own database
// connection; every input is checked here, and the database refuses double-booking.

const DAY_MS = 24 * 3600_000
const MAX_UPCOMING_PER_GUEST = 3
/** Hold the time a little longer than they have to pay. */
const HOLD_MINUTES = CHECKOUT_MINUTES + 2

// ── Manage links ─────────────────────────────────────────────────────────────────────────────────────

function linkKey() {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'booking manage links') : null
}

/** Proves someone is a booking's guest: it's in their emailed link, and in a cookie in the browser that booked. */
export function guestToken(bookingId: string) {
  const key = linkKey()
  return key ? manageToken(bookingId, key) : undefined
}

/** Holds a guestToken for the confirmation page (D-079). */
export const BOOKED_COOKIE = 'booked'

/** The guest's private link to reschedule or cancel, or undefined if links aren't set up on this server. */
export function manageUrl(bookingId: string) {
  const token = guestToken(bookingId)
  return token ? `${siteUrl}/m/${token}` : undefined
}

export function bookingIdFromToken(token: string) {
  const key = linkKey()
  return key ? verifyManageToken(token, key) : null
}

/** A host's private link to answer a request (D-105). Each host's own row makes theirs, with a key guests' links don't use. */
function answerKey() {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'booking request links') : null
}

export function answerUrl(hostRowId: string) {
  const key = answerKey()
  return key ? `${siteUrl}/r/${manageToken(hostRowId, key)}` : `${siteUrl}/app/bookings/${hostRowId}`
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────────

export interface PublicPage {
  page: BookingPage
  business: { id: string; name: string; slug: string; timezone: string; logoPath: string | null; websiteUrl: string | null; kind: 'personal' | 'business' }
  /** The person's photo, on a personal account (D-077). */
  photoPath: string | null
  /** The host's name, or for a shared page (D-061) a description of who takes the call. */
  hostName: string
  hostEmail: string | null
  /** A group takes the call: whoever's free (D-061), or all of them (D-095). */
  shared: boolean
  /** Everyone who might host it. */
  hosts: Host[]
}

/** An event type, not a client link's own settings, which only that link opens (D-138). */
const isEventType = eq(bookingPages.forClientLink, false)

export const findPublicPage = cache(async (businessSlug: string, pageSlug: string) =>
  (SLUG_PATTERN.test(businessSlug) ? bookablePage(and(eq(businesses.slug, businessSlug), eq(bookingPages.slug, pageSlug), isEventType)) : null))

/** What a client link books (D-138). Null while nobody can host it. */
export const clientLinkPage = (link: { page: Pick<BookingPage, 'id'> }) => bookablePage(eq(bookingPages.id, link.page.id))

async function bookablePage(which: SQL | undefined): Promise<PublicPage | null> {
  const rows = await adminDb()
    .select({ page: bookingPages, business: { id: businesses.id, name: businesses.name, slug: businesses.slug, timezone: businesses.timezone, logoPath: businesses.logoPath, websiteUrl: businesses.websiteUrl, kind: businesses.kind }, hostName: profiles.fullName, hostEmail: profiles.email, hostPhoto: profiles.avatarPath, hostActive: memberships.id })
    .from(bookingPages)
    .innerJoin(businesses, eq(businesses.id, bookingPages.businessId))
    .leftJoin(memberships, and(eq(memberships.id, bookingPages.hostMembershipId), eq(memberships.status, 'active')))
    .leftJoin(profiles, eq(profiles.id, memberships.userId))
    .where(and(which, eq(bookingPages.active, true)))
    .limit(1)
  const r = rows[0]
  if (!r) return null
  const hosts = await hostsOf(r.page)
  if (!r.page.hostMembershipId) {
    const { always, pools } = splitHosts(r.page, hosts)
    // Nobody's left to host it together.
    if (r.page.needsEveryone && !hosts.length) return null
    return { page: r.page, business: r.business, photoPath: null, hostName: whoHosts({ always: always.map((h) => h.name), pools: r.page.needsEveryone ? pools.length : 1 }, r.business.name), hostEmail: null, shared: true, hosts }
  }
  // A single-host page whose host has left isn't bookable.
  if (!r.hostActive) return null
  return { page: r.page, business: r.business, photoPath: r.business.kind === 'personal' ? r.hostPhoto : null, hostName: r.hostName ?? r.business.name, hostEmail: r.hostEmail, shared: false, hosts }
}

/**
 * Where a booking link goes now, if its owner has changed it (D-099): their own link, one of their event types'
 * links, or both. Null when nothing has changed or nobody ever had it.
 */
export async function movedLink(businessSlug: string, pageSlug?: string): Promise<{ business: string; page?: string } | null> {
  if (!SLUG_PATTERN.test(businessSlug)) return null
  const db = adminDb()
  // Nobody can take a link that still forwards, so at most one of these matches.
  const [business] = await db.select({ id: businesses.id, slug: businesses.slug }).from(businesses)
    .leftJoin(oldBusinessLinks, and(eq(oldBusinessLinks.businessId, businesses.id), eq(oldBusinessLinks.slug, businessSlug)))
    .where(or(eq(businesses.slug, businessSlug), isNotNull(oldBusinessLinks.slug))).limit(1)
  if (!business) return null
  if (pageSlug === undefined) return business.slug === businessSlug ? null : { business: business.slug }
  // An event type using the link today comes before one that used to.
  const [page] = await db.select({ slug: bookingPages.slug }).from(bookingPages)
    .leftJoin(oldPageLinks, and(eq(oldPageLinks.bookingPageId, bookingPages.id), eq(oldPageLinks.slug, pageSlug)))
    .where(and(eq(bookingPages.businessId, business.id), eq(bookingPages.active, true), isEventType, or(eq(bookingPages.slug, pageSlug), isNotNull(oldPageLinks.slug)))).limit(1)
  // Otherwise a group's page (D-152).
  const [group] = page ? [] : await db.select({ slug: teamGroups.slug }).from(teamGroups)
    .leftJoin(oldGroupLinks, and(eq(oldGroupLinks.groupId, teamGroups.id), eq(oldGroupLinks.slug, pageSlug)))
    .where(and(eq(teamGroups.businessId, business.id), or(eq(teamGroups.slug, pageSlug), isNotNull(oldGroupLinks.slug)))).limit(1)
  // Or a form's (D-165).
  const [form] = page ?? group ? [] : await db.select({ slug: routingForms.slug }).from(routingForms)
    .leftJoin(oldFormLinks, and(eq(oldFormLinks.formId, routingForms.id), eq(oldFormLinks.slug, pageSlug)))
    .where(and(eq(routingForms.businessId, business.id), or(eq(routingForms.slug, pageSlug), isNotNull(oldFormLinks.slug)))).limit(1)
  const now = page ?? group ?? form
  if (!now || (business.slug === businessSlug && now.slug === pageSlug)) return null
  return { business: business.slug, page: now.slug }
}

/**
 * An event type that's turned off, for someone who works there and opened its link (D-129). They should hear why
 * it doesn't work. Anyone else is told there's no such page.
 */
export async function turnedOffPage(businessSlug: string, pageSlug: string, userId: string) {
  if (!SLUG_PATTERN.test(businessSlug)) return null
  const [row] = await adminDb().select({ id: bookingPages.id, title: bookingPages.title, businessId: businesses.id }).from(bookingPages)
    .innerJoin(businesses, eq(businesses.id, bookingPages.businessId))
    .innerJoin(memberships, and(eq(memberships.businessId, businesses.id), eq(memberships.userId, userId), eq(memberships.status, 'active')))
    .where(and(eq(businesses.slug, businessSlug), eq(bookingPages.slug, pageSlug), eq(bookingPages.active, false), isEventType)).limit(1)
  return row ?? null
}

/** Whose public pages these are, for the frame around them. */
export async function businessIdForSlug(slug: string) {
  if (!SLUG_PATTERN.test(slug)) return null
  const [row] = await adminDb().select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug))
  return row?.id ?? null
}

export async function businessIdForBooking(bookingId: string) {
  const [row] = await adminDb().select({ id: bookings.businessId }).from(bookings).where(eq(bookings.id, bookingId))
  return row?.id ?? null
}

/** The host's own color (D-108), while their plan includes it. */
export const brandColorOf = cache(async (businessId: string) => {
  if (!(await workspacePlan(businessId)).limits.brandColor) return null
  const [row] = await adminDb().select({ color: businesses.brandColor }).from(businesses).where(eq(businesses.id, businessId))
  return row?.color ?? null
})

/** A business's own Google Analytics and Meta Pixel (D-164), or null when it has neither or its plan doesn't include them. */
export const measuringOf = cache(async (businessId: string): Promise<Measuring | null> => {
  const [row] = await adminDb().select({ googleAnalyticsId: businesses.googleAnalyticsId, metaPixelId: businesses.metaPixelId }).from(businesses).where(eq(businesses.id, businessId))
  return (row?.googleAnalyticsId || row?.metaPixelId) && (await workspacePlan(businessId)).limits.measuring ? row : null
})

export async function listPublicPages(businessSlug: string, groupSlug?: string) {
  // Any one-word address on the site lands here (D-077), so don't ask the database about impossible ones.
  if (!SLUG_PATTERN.test(businessSlug) || (groupSlug !== undefined && !PAGE_SLUG_PATTERN.test(groupSlug))) return null
  const db = adminDb()
  const [rows, groups] = await Promise.all([
    db.select({ business: { id: businesses.id, name: businesses.name, slug: businesses.slug, logoPath: businesses.logoPath, about: businesses.about, websiteUrl: businesses.websiteUrl, contactEmail: businesses.contactEmail, kind: businesses.kind }, photoPath: profiles.avatarPath, page: { id: bookingPages.id, hostMembershipId: bookingPages.hostMembershipId, guestPicks: bookingPages.guestPicks, groupId: bookingPages.groupId, slug: bookingPages.slug, title: bookingPages.title, description: bookingPages.description, durationMinutes: bookingPages.durationMinutes, priceCents: bookingPages.priceCents, lengths: bookingPages.lengths, places: bookingPages.places } })
      .from(businesses)
      .leftJoin(bookingPages, and(eq(bookingPages.businessId, businesses.id), eq(bookingPages.active, true), eq(bookingPages.unlisted, false)))
      .leftJoin(profiles, and(eq(businesses.kind, 'personal'), eq(profiles.id, businesses.createdBy)))
      .where(eq(businesses.slug, businessSlug))
      .orderBy(bookingPages.title),
    db.select({ id: teamGroups.id, name: teamGroups.name, slug: teamGroups.slug, about: teamGroups.about }).from(teamGroups)
      .innerJoin(businesses, eq(businesses.id, teamGroups.businessId)).where(eq(businesses.slug, businessSlug)).orderBy(teamGroups.name),
  ])
  if (rows.length === 0) return null
  const group = groupSlug === undefined ? null : groups.find((g) => g.slug === groupSlug)
  if (group === undefined) return null
  const pages = rows.flatMap((r) => (r.page?.slug && (!group || r.page.groupId === group.id) ? [r.page] : []))
  return { business: rows[0].business, photoPath: rows[0].photoPath, pages: await sayWhose(pages), people: await peopleToChoose(pages), group, /** Groups with something to book. */ groups: groups.filter((g) => pages.some((p) => p.groupId === g.id)) }
}

/** Adds whose it is where two have the same name, such as copies of a template (D-157). */
async function sayWhose<P extends { title: string; hostMembershipId: string | null }>(pages: P[]): Promise<(P & { whose?: string })[]> {
  const same = pages.filter((p) => p.hostMembershipId && pages.some((q) => q !== p && q.title.trim().toLowerCase() === p.title.trim().toLowerCase()))
  if (!same.length) return pages
  const rows = await adminDb().select({ id: memberships.id, name: profiles.fullName }).from(memberships).innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(inArray(memberships.id, same.map((p) => p.hostMembershipId!)))
  const nameOf = new Map(rows.map((r) => [r.id, r.name]))
  return pages.map((p) => (same.includes(p) ? { ...p, whose: nameOf.get(p.hostMembershipId!) ?? undefined } : p))
}

/** Who guests can choose from (D-150), and the event types each can be chosen for. */
async function peopleToChoose(pages: { id: string; guestPicks: boolean }[]): Promise<(Person & { photoPath: string | null; pages: string[] })[]> {
  const ids = pages.filter((p) => p.guestPicks).map((p) => p.id)
  if (!ids.length) return []
  const rows = await adminDb()
    .select({ id: memberships.id, name: profiles.fullName, photoPath: profiles.avatarPath, page: bookingPageHosts.bookingPageId })
    .from(bookingPageHosts)
    .innerJoin(memberships, and(eq(memberships.id, bookingPageHosts.membershipId), eq(memberships.status, 'active')))
    .innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(inArray(bookingPageHosts.bookingPageId, ids))
    .orderBy(memberships.createdAt, memberships.id)
  const people = new Map<string, Person & { photoPath: string | null; pages: string[] }>()
  for (const { id, name, photoPath, page } of rows) {
    const known = people.get(id)
    if (known) known.pages.push(page)
    else people.set(id, { id, name: name ?? 'One of our hosts', photoPath, pages: [page] })
  }
  return [...people.values()]
}

/** The business's connected Stripe account, if it can take card payments right now. */
export async function paymentAccount(businessId: string): Promise<string | null> {
  const row = await getStripeAccount(businessId)
  return row && !row.disconnectedAt && row.chargesEnabled ? row.stripeAccountId : null
}

// ── Availability ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Who a membership's bookings belong to and the hours that apply (D-057, D-059): the person, their time zone, their own
 * hours for this business (null = their default hours), where its bookings go on their calendar, and the
 * business's opening hours and time zone.
 */
async function hostContext(membershipId: string) {
  const [row] = await adminDb()
    .select({
      userId: memberships.userId,
      businessHours: membershipAvailability.offeredHours,
      // The calendar first: picked columns read as nothing at all when the first of them is empty.
      destination: { calendarId: membershipAvailability.destinationCalendarId, accountId: membershipAvailability.destinationAccountId },
      openingHours: businesses.openingHours,
      businessTimezone: businesses.timezone,
      timezone: sql<string>`coalesce(${availabilitySchedules.timezone}, ${businesses.timezone})`,
      // The whole row: picked columns read as no row at all when the first of them is empty.
      most: availabilityLimits,
    })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .leftJoin(availabilitySchedules, eq(availabilitySchedules.userId, memberships.userId))
    .leftJoin(membershipAvailability, eq(membershipAvailability.membershipId, memberships.id))
    .leftJoin(availabilityLimits, eq(availabilityLimits.userId, memberships.userId))
    .where(eq(memberships.id, membershipId))
    .limit(1)
  return row
}

export type SlotsResult = { starts: Date[]; calendarUnavailable: boolean }

/**
 * Bookable start times for a page between `from` and `to`: the host's weekly hours (limited to the
 * hours they offer this business), minus their time off, busy times on their calendars, and their
 * confirmed bookings and unexpired payment holds in every business they work with (D-057). If their
 * calendar can't be read, nothing is offered: an unknown time isn't a free one.
 */
/**
 * A member's time for one business between the given bounds: their open hours (see hoursForBusiness:
 * their hours for that business inside its opening hours, minus time off) and everything that makes them busy (bookings and
 * payment holds in every business they work with, plus busy times on their calendars). `unknown` when their
 * calendar can't be read: an unknown time is never treated as free. `recent` accepts what we heard up to
 * a minute ago, for showing times to guests (D-079). `hours` are the event type's own, if it has any (D-103).
 * `anyHours` is round the clock instead (D-163), when time off counts as something they're doing. So it does with the
 * `exact` times someone picked for a one-off meeting (D-167).
 */
async function memberTime(membershipId: string, open: { from: Date; to: Date }, busyRange: { from: Date; to: Date }, now: Date, { ignoreBookingId, recent = false, hours, anyHours = false, exact, orExact }: { ignoreBookingId?: string; recent?: boolean; hours?: WeeklyWindow[] | null; anyHours?: boolean } & ExactTimes = {}): Promise<{ open: Interval[]; busy: Interval[]; userId: string; timezone: string; most: Most | null } | 'unknown' | null> {
  const db = adminDb()
  const host = await hostContext(membershipId)
  if (!host) return null
  // Their date may be a day either side of ours, so look a little wider.
  const dateNear = (at: Date, days: number) => new Date(at.getTime() + days * DAY_MS).toISOString().slice(0, 10)
  const [[saved], timeOff, dates, booked, onCalendars] = await Promise.all([
    db.select().from(availabilitySchedules).where(eq(availabilitySchedules.userId, host.userId)).limit(1),
    db.select({ start: availabilityTimeOff.startsAt, end: availabilityTimeOff.endsAt }).from(availabilityTimeOff).where(and(eq(availabilityTimeOff.userId, host.userId), lt(availabilityTimeOff.startsAt, open.to), gt(availabilityTimeOff.endsAt, open.from))),
    db.select({ date: availabilityDateHours.date, hours: availabilityDateHours.hours }).from(availabilityDateHours).where(and(eq(availabilityDateHours.userId, host.userId), between(availabilityDateHours.date, dateNear(open.from, -1), dateNear(open.to, 1)))),
    db
      .select({ start: bookings.startsAt, end: bookings.endsAt })
      .from(bookings)
      .where(and(eq(bookings.hostUserId, host.userId), holding(now), lt(bookings.startsAt, busyRange.to), gt(bookings.endsAt, busyRange.from), notPartOf(ignoreBookingId))),
    // Every calendar they've connected (D-177). One that can't be read means we don't know when they're free.
    busyTimesOf(host.userId, busyRange.from, busyRange.to, { recent }).catch((error) => {
      if (!(error instanceof CalendarDisconnected)) report('Reading busy times failed', error, KEEPS_FAILING)
      return 'unknown' as const
    }),
  ])
  if (onCalendars === 'unknown') return 'unknown'
  // Nobody needs to save hours before they can be booked: until they do, weekdays 9 to 5 in this business's time zone.
  const schedule = saved ?? { timezone: host.businessTimezone, weeklyHours: DEFAULT_WEEKLY_HOURS }

  const busy: Interval[] = [...booked]
  if (onCalendars.length) {
    // When rescheduling, the booking's own event shows as busy; don't let it block itself.
    const [own] = ignoreBookingId ? await db.select({ start: bookings.startsAt, end: bookings.endsAt }).from(bookings).where(eq(bookings.id, ignoreBookingId)).limit(1) : []
    busy.push(...(own ? onCalendars.filter((b) => !(b.start.getTime() === own.start.getTime() && b.end.getTime() === own.end.getTime())) : onCalendars))
  }

  if (anyHours) return { open: roundTheClock(host.businessTimezone, open.from, open.to), busy: [...busy, ...timeOff], userId: host.userId, timezone: host.timezone, most: host.most }
  if (exact) return { open: exact, busy: [...busy, ...timeOff], userId: host.userId, timezone: host.timezone, most: host.most }
  const openHours = hoursForBusiness({
    personTimezone: schedule.timezone,
    defaultHours: parseWeeklyHours(schedule.weeklyHours),
    businessHours: host.businessHours ? parseWeeklyHours(host.businessHours) : null,
    openingHours: host.openingHours ? parseWeeklyHours(host.openingHours) : null,
    eventHours: hours,
    businessTimezone: host.businessTimezone,
    from: open.from,
    to: open.to,
    timeOff,
    dateHours: parseDateHours(dates),
  })
  if (orExact) return { open: merge([...openHours, ...orExact]), busy: [...busy, ...timeOff], userId: host.userId, timezone: host.timezone, most: host.most }
  return { open: openHours, busy, userId: host.userId, timezone: host.timezone, most: host.most }
}

/** The times picked for a one-off meeting (D-167): only those for its guest, or those as well as the usual hours for a host who moves it. */
type ExactTimes = { exact?: Interval[] | null; orExact?: Interval[] | null }

/** Leaves out a booking, and its rows for any other hosts (D-095). */
const notPartOf = (bookingId?: string) => (bookingId ? and(ne(bookings.id, bookingId), or(isNull(bookings.mainBookingId), ne(bookings.mainBookingId, bookingId))) : undefined)

/** Someone who hosts an event type, with what they have of their own there (D-150). */
export type Host = PageHost & Person & { photoPath: string | null }

/** Who takes an event type's bookings: its one host, or everyone active in its group (D-061). */
export async function hostsOf(page: Pick<BookingPage, 'id' | 'hostMembershipId'>): Promise<Host[]> {
  // One host has nothing of their own: the event type's settings are theirs.
  if (page.hostMembershipId) return [{ id: page.hostMembershipId, name: '', photoPath: null, pool: null, priority: 0, hours: null, locationType: null, locationDetail: null }]
  const rows = await adminDb()
    .select({ id: bookingPageHosts.membershipId, name: profiles.fullName, photoPath: profiles.avatarPath, pool: bookingPageHosts.pool, priority: bookingPageHosts.priority, hours: bookingPageHosts.hours, locationType: bookingPageHosts.locationType, locationDetail: bookingPageHosts.locationDetail })
    .from(bookingPageHosts)
    .innerJoin(memberships, and(eq(memberships.id, bookingPageHosts.membershipId), eq(memberships.status, 'active')))
    .leftJoin(profiles, eq(profiles.id, memberships.userId))
    .where(eq(bookingPageHosts.bookingPageId, page.id))
    // As the form lists them. Saving puts them all in at once, so when that was says nothing.
    .orderBy(memberships.createdAt, memberships.id)
  // Hours that can't be read are no hours: unknown isn't free.
  return rows.map((r) => ({ ...r, name: r.name ?? 'One of our hosts', hours: r.hours && parseWeeklyHours(r.hours) }))
}

/** Everyone hosting a booking, its main host first. Usually that's one person (D-095). */
export async function bookingHosts(b: Pick<Booking, 'id' | 'hostMembershipId'>): Promise<string[]> {
  return [b.hostMembershipId, ...(await extraHosts(b.id)).map((r) => r.hostMembershipId)]
}

/** The rows for a booking's other hosts (D-095). */
const extraHosts = (bookingId: string, db: Exec = adminDb()) => db.select().from(bookings).where(eq(bookings.mainBookingId, bookingId)).orderBy(bookings.id)

/** `teams` is who could host, one entry for each group of people a booking could be with (see hosting.ts), and when. */
export type HostSlots = SlotsResult & { teams: TeamSlots[] }
type TeamSlots = { hosts: string[]; starts: Date[] }

/**
 * Bookable start times for a page between `from` and `to`. One host: their time for this business (see
 * memberTime) with the page's length, buffers and notice. A shared page (D-061): every time at least one
 * of its hosts is free. People who host together (D-095, D-150): times everyone who's always there is free, and
 * someone from each pool. A host whose calendar can't be read offers nothing (an unknown time isn't a
 * free one); `calendarUnavailable` says so when that leaves no times at all. `hosts` is who has to be there: who
 * already has the booking, when a guest moves one, or who the guest chose. `recent` is for showing times, never for
 * accepting one (see memberTime).
 */
export async function availableStarts(page: PageToBook, from: Date, to: Date, now = new Date(), opts: PageStartOptions = {}): Promise<HostSlots> {
  return (await availableStartsFor(page, [page.durationMinutes], from, to, now, opts))[0]
}

type PageStartOptions = { ignoreBookingId?: string; hosts?: string[]; recent?: boolean }

/** The same for several lengths (D-100), in the order given. Calendars are only read once. */
export async function availableStartsFor(page: PageToBook, lengths: number[], from: Date, to: Date, now = new Date(), opts: PageStartOptions = {}): Promise<HostSlots[]> {
  const hosts = await hostsOf(page)
  const teams = opts.hosts ? [opts.hosts] : teamsOf(page, hosts)
  const found = await teamStarts(page, lengths, teams, from, to, now, { ...opts, limit: page, hours: hoursOf(page, hosts), anyHours: page.anyHours, exact: parseOpenTimes(page.openTimes) })
  return found.map((results) => {
    const starts = [...new Set(results.flatMap((r) => r.starts.map(Number)))].sort((a, b) => a - b).map((t) => new Date(t))
    return { starts, calendarUnavailable: starts.length === 0 && results.some((r) => r.calendarUnavailable), teams: results }
  })
}

/** The teams who can start then. */
const freeTeams = ({ teams }: HostSlots, start: Date) => teams.filter((t) => t.starts.some((s) => s.getTime() === start.getTime())).map((t) => t.hosts)

type SlotRules = Pick<BookingPage, 'bufferBeforeMinutes' | 'bufferAfterMinutes' | 'minNoticeMinutes'>

/** `limit` is the event type a guest is booking, whose limits apply along with its hosts' own (D-090, D-160). */
type StartOptions = { ignoreBookingId?: string; recent?: boolean; limit?: PageLimit; hours?: HoursOf; anyHours?: boolean } & ExactTimes

/** An event type to find times for. With `byHost`, someone on the host's side is booking it, so nobody's limits apply (see hostRules). With `anyHours`, neither do their hours (D-163). */
type PageToBook = BookingPage & { byHost?: boolean; anyHours?: boolean }
type PageLimit = Pick<PageToBook, 'id' | keyof Most | 'byHost'>

/** An event type's own hours, or null when it uses its hosts' usual ones (D-103). Hours that can't be read are no hours: unknown isn't free. */
const ownHours = (page: Pick<BookingPage, 'hours'> | undefined) => (page?.hours ? parseWeeklyHours(page.hours) : null)

/** When each host takes an event type: at their own times for it (D-150), or its own, or null for their usual ones. */
type HoursOf = (membershipId: string) => WeeklyWindow[] | null
const hoursOf = (page: Pick<BookingPage, 'hours'> | undefined, hosts: PageHost[]): HoursOf => (id) => hosts.find((h) => h.id === id)?.hours ?? ownHours(page)

type Limited = Pick<HostToBook, 'membershipId' | 'userId' | 'timezone' | 'most'>

/** Which times between `from` and `to` are in a day, week or month with no room left, going by the bookings that `whose` picks out. A group event's session counts once. */
async function noRoom(most: Most | null, whose: SQL | undefined, timezone: string, from: Date, to: Date, now: Date, ignoreBookingId?: string, db: Exec = adminDb()): Promise<(start: Date) => boolean> {
  if (!hasLimit(most)) return () => false
  const near = daysNear(most) * DAY_MS
  const rows = await db.select({ start: bookings.startsAt }).from(bookings)
    .where(and(whose, isNull(bookings.sessionId), holding(now), between(bookings.startsAt, new Date(from.getTime() - near), new Date(to.getTime() + near)), notPartOf(ignoreBookingId)))
  return fullTimes(most, rows.map((r) => r.start), timezone)
}

/** When a host has the most bookings they take: of this event type (D-090), or of everything they do, in every business (D-160). */
async function fullAround(limit: StartOptions['limit'], host: Limited, from: Date, to: Date, now: Date, ignoreBookingId?: string, db: Exec = adminDb()): Promise<(start: Date) => boolean> {
  if (!limit || limit.byHost) return () => false
  const here = await noRoom(limit, and(eq(bookings.bookingPageId, limit.id), eq(bookings.hostMembershipId, host.membershipId)), host.timezone, from, to, now, ignoreBookingId, db)
  const anywhere = await noRoom(host.most, eq(bookings.hostUserId, host.userId), host.timezone, from, to, now, ignoreBookingId, db)
  return (start) => here(start) || anywhere(start)
}

/** Someone's own limits on their bookings (D-160), and which times those leave no room for. */
export async function ownLimits(userId: string, timezone: string, from: Date, to: Date, now = new Date()): Promise<{ most: Most | null; full: (start: Date) => boolean }> {
  const [most = null] = await adminDb().select({ maxPerDay: availabilityLimits.maxPerDay, maxPerWeek: availabilityLimits.maxPerWeek, maxPerMonth: availabilityLimits.maxPerMonth }).from(availabilityLimits).where(eq(availabilityLimits.userId, userId)).limit(1)
  return { most, full: await noRoom(most, eq(bookings.hostUserId, userId), timezone, from, to, now) }
}

/**
 * Runs `save` unless one of these hosts has no room left then (D-090, D-160). Locking what has the limit first, the event
 * type or the person, makes people who book at the same moment go one at a time, so the last place can't be taken twice.
 */
async function withinLimits<T>(limit: StartOptions['limit'], hosts: Limited[], start: Date, now: Date, save: (db: Exec) => Promise<T>, ignoreBookingId?: string): Promise<T | 'full'> {
  const people = hosts.filter((h) => hasLimit(h.most)).map((h) => h.userId)
  if (!limit || limit.byHost || (!hasLimit(limit) && !people.length)) return save(adminDb())
  return adminDb().transaction(async (tx) => {
    // Always the event type first, and then people in the same order, so two guests can't block each other.
    if (hasLimit(limit)) await tx.select({ id: bookingPages.id }).from(bookingPages).where(eq(bookingPages.id, limit.id)).for('no key update')
    if (people.length) await tx.select({ id: availabilityLimits.userId }).from(availabilityLimits).where(inArray(availabilityLimits.userId, people)).orderBy(availabilityLimits.userId).for('no key update')
    for (const host of hosts) if ((await fullAround(limit, host, start, start, now, ignoreBookingId, tx))(start)) return 'full'
    return save(tx)
  })
}

/** When one person can start, or several people together (D-095). */
async function hostStarts(page: SlotRules & { durationMinutes: number }, hosts: string[], from: Date, to: Date, now: Date, opts: StartOptions = {}): Promise<SlotsResult> {
  return (await teamStarts(page, [page.durationMinutes], [hosts], from, to, now, opts))[0][0]
}

/** When each team can start: an entry for each length, with one for each team, in the order given. Nobody's calendar is read twice. */
async function teamStarts(page: SlotRules, lengths: number[], teams: string[][], from: Date, to: Date, now: Date, opts: StartOptions): Promise<(TeamSlots & SlotsResult)[][]> {
  // A day either side: open hours start from the coach's day (so starts line up 9:00, 9:30 … not
  // 11:02, 11:32 …), and slots near the edges still get their full length, buffers and time off checked.
  const before = page.bufferBeforeMinutes * 60_000
  const after = page.bufferAfterMinutes * 60_000
  const pad = before + after + Math.max(...lengths) * 60_000
  const times = new Map(await Promise.all([...new Set(teams.flat())].map(async (id) => {
    const time = await memberTime(
      id,
      { from: new Date(from.getTime() - DAY_MS), to: new Date(to.getTime() + DAY_MS) },
      { from: new Date(from.getTime() - pad), to: new Date(to.getTime() + pad) },
      now,
      { ...opts, hours: opts.hours?.(id) },
    )
    return [id, time && (time === 'unknown' ? time : { ...time, busy: merge(time.busy), full: await fullAround(opts.limit, { membershipId: id, ...time }, from, to, now, opts.ignoreBookingId) })] as const
  })))
  // When everyone in each team has open hours, or whether a calendar kept us from knowing.
  const together = teams.map((hosts) => {
    const known = hosts.map((id) => times.get(id)).filter((t) => t !== null && t !== undefined && t !== 'unknown')
    if (!known.length || known.length < hosts.length) return { hosts, open: [], calendarUnavailable: hosts.some((id) => times.get(id) === 'unknown') }
    return { hosts, open: known.map((t) => t.open).reduce((a, b) => intersect(a, b)), calendarUnavailable: false }
  })
  return lengths.map((durationMinutes) => {
    // Someone can be in many teams, so what's worked out about their day is kept for the next one.
    const free = new Map<string, Map<number, boolean>>()
    const isFree = (id: string, start: Date) => {
      const at = start.getTime()
      const mine = free.get(id) ?? new Map<number, boolean>()
      const known = mine.get(at)
      if (known !== undefined) return known
      const time = times.get(id)
      if (!time || time === 'unknown') return false
      const result = !time.busy.some((b) => b.start.getTime() < at + durationMinutes * 60_000 + after && b.end.getTime() > at - before)
        && !time.full(start)
      free.set(id, mine.set(at, result))
      return result
    }
    return together.map(({ hosts, open, calendarUnavailable }) => ({
      hosts, calendarUnavailable,
      starts: bookableStarts(open, { durationMinutes, minNoticeMinutes: page.minNoticeMinutes, now }).filter((s) => s >= from && s <= to && hosts.every((id) => isFree(id, s))),
    }))
  })
}

/**
 * When a member is free for this business between `from` and `to` (D-058): the owner's team view.
 * Only free ranges come back, never what makes someone busy. Null if they haven't set hours. `hours` are an event type's own (D-103).
 */
export async function freeTimes(membershipId: string, from: Date, to: Date, now = new Date(), hours?: WeeklyWindow[] | null, orExact?: Interval[] | null): Promise<Interval[] | 'unknown' | null> {
  const time = await memberTime(membershipId, { from, to }, { from, to }, now, { hours, orExact })
  if (time === 'unknown' || time === null) return time
  return subtract(time.open, time.busy)
}

/** An event type as its host's side books it for a guest (D-106): any free time, without the limits set for guests, and nothing to pay. */
const hostRules = (page: BookingPage, anyHours = false): PageToBook => ({ ...page, minNoticeMinutes: 0, windowDays: MAX_LOOKAHEAD_DAYS, bookableUntil: null, priceCents: null, byHost: true, anyHours })

/** Times the host's side can book for a guest (D-106). `host` is who has to be free, on an event type people take in turn. `anyHours` adds the ones outside their hours (D-163). */
export async function timesToBook(page: BookingPage, host?: string, now = new Date(), anyHours = false): Promise<SlotsResult> {
  const rules = hostRules(page, anyHours)
  const { from, to } = bookingWindow(rules, now)
  const found = await (page.places ? groupStarts : availableStarts)(rules, from, to, now, { hosts: host ? [host] : undefined, recent: true })
  return { starts: found.starts.filter((s) => s > now), calendarUnavailable: found.calendarUnavailable }
}

/** The times its booking page is showing guests (D-168). `host` is who they'd be with, where guests can choose. */
export async function guestTimes(page: BookingPage, host?: string, now = new Date()): Promise<SlotsResult> {
  const { from, to } = bookingWindow(page, now)
  if (page.places) return groupStarts(page, from, to, now, { recent: true })
  const { starts, teams, calendarUnavailable } = await availableStarts(page, from, to, now, { recent: true })
  if (!host) return { starts, calendarUnavailable }
  const theirs = new Set(teams.filter((t) => t.hosts.includes(host)).flatMap((t) => t.starts.map(Number)))
  return { starts: starts.filter((s) => theirs.has(s.getTime())), calendarUnavailable }
}

export function bookingWindow(page: BookingPage, now = new Date()) {
  const to = now.getTime() + Math.min(page.windowDays, MAX_LOOKAHEAD_DAYS) * DAY_MS
  // A client link can have a last day (D-138).
  return { from: now, to: new Date(page.bookableUntil ? Math.min(to, page.bookableUntil.getTime() - 1) : to) }
}

/** How many live calls each coach already has from this page, recent and upcoming, for spreading calls evenly. */
async function pageLoad(pageId: string, hosts: string[], now: Date) {
  const rows = await adminDb()
    .select({ host: bookings.hostMembershipId, n: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(eq(bookings.bookingPageId, pageId), inArray(bookings.hostMembershipId, hosts), isNull(bookings.sessionId), holding(now), gt(bookings.startsAt, new Date(now.getTime() - 30 * DAY_MS))))
    .groupBy(bookings.hostMembershipId)
  return new Map(rows.map((r) => [r.host, r.n]))
}

/** People's names, in the order given. */
async function memberNames(membershipIds: string[]) {
  if (!membershipIds.length) return []
  const rows = await adminDb().select({ id: memberships.id, name: profiles.fullName }).from(memberships).innerJoin(profiles, eq(profiles.id, memberships.userId)).where(inArray(memberships.id, membershipIds))
  return membershipIds.flatMap((id) => rows.find((r) => r.id === id)?.name ?? [])
}

const listNames = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names)

/** Of several people hosting together, the one whose calendar or Zoom account should make the meeting link (D-095). */
async function leadHost(hosts: { userId: string }[], locationType: BookingPage['locationType']) {
  if (locationType === 'zoom') {
    for (const [i, h] of hosts.entries()) if ((await getZoomConnection(h.userId))?.status === 'active') return i
    return 0
  }
  // Also when there's no link to make: their calendar can then invite the guest.
  for (const [i, h] of hosts.entries()) if (hasActive(await accountsOf(h.userId), locationType === 'google_meet' ? 'google' : undefined)) return i
  return 0
}

// ── Booking ──────────────────────────────────────────────────────────────────────────────────────────

export type BookResult = { ok: true; bookingId: string; checkoutUrl?: string; /** What they're asked to pay there. */ priceCents?: number } | { ok: false; reason: 'taken' | 'limit' | 'calendar' | 'payments' | 'sessions' | 'code' }

export interface GuestExtras {
  answers: BookingAnswer[]
  /** Email addresses of people they're bringing (D-101). */
  others?: string[]
  /** Someone on the host's side is booking it for the guest (D-106). `host` is who has to take it, on an event type people take in turn. `anyHours` when they chose a time outside the usual ones (D-163). */
  addedBy?: { userId: string; host?: string; anyHours?: boolean; /** One of several people booked together (D-170): the host hears once, with the `last` of them. */ together?: 'more' | 'last' }
  /** Who the guest chose to meet (D-150), where they can choose. */
  host?: string
  /** A form chose that person (D-165), so the event type doesn't have to let guests choose. */
  routed?: { token: string }
  /** The client link they're booking with (D-137), whose page this is. */
  clientLinkId?: string
  /** That link is a one-off (D-167), which ends on the usual confirmation page. */
  oneOff?: boolean
  /** The code they typed (D-171), if there's a price for it to take something off. */
  discount?: DiscountCode
}

/** The admin connection, or a transaction on it (so callers inside a transaction don't need a second connection). */
type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

/** Someone else has the time. Two people going for the same several hosts at once can also show up as a deadlock (40P01). */
const isOverlap = (error: unknown) => ['23P01', '40P01'].includes((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code ?? '')

type HostToBook = { membershipId: string; userId: string; timezone: string; most: Most | null }

/**
 * Offers a time to the teams who are free until `save` books one of them (D-061). The people with the highest priority
 * come first, and then whoever has the fewest recent bookings from it (see bestFirst). If the database says that
 * someone was just booked by someone else, the next team gets it. `place` is where they meet (D-150). Returns the
 * main host, if anyone got it.
 */
async function giveToHosts(page: PageToBook, free: string[][], start: Date, now: Date, save: (tx: Exec, hosts: HostToBook[], lead: number, place: Place) => Promise<unknown>): Promise<string | null> {
  const people = await hostsOf(page)
  const order = free.length > 1 ? bestFirst(free, page, people, await pageLoad(page.id, [...new Set(free.flat())], now)) : free
  for (const team of order) {
    const hosts = (await Promise.all(team.map(async (membershipId) => ({ membershipId, ...(await hostContext(membershipId))! })))).filter((h) => h.userId)
    if (hosts.length < team.length) continue
    // Free up times whose hold ran out, so they don't block this booking.
    await adminDb().update(bookings).set({ status: 'expired' }).where(and(inArray(bookings.hostUserId, hosts.map((h) => h.userId)), lapsed(now)))
    const place = placeOf(page, people.find((p) => p.id === team[0]))
    const lead = hosts.length > 1 ? await leadHost(hosts, place.locationType) : 0
    try {
      if (await withinLimits(page, hosts, start, now, (tx) => save(tx, hosts, lead, place)) === 'full') continue
      return hosts[lead].membershipId
    } catch (error) {
      if (isOverlap(error)) continue
      throw error
    }
  }
  return null
}

/**
 * Whose row is whose when a booking is saved: the main one, and one for each other host (D-095). They're saved in one
 * statement, so it's everyone or nobody, and always in the same order, so two guests can't block each other.
 */
const rowsFor = (hosts: HostToBook[], lead: number, id: string) => hosts
  .map((host, i) => ({ hostMembershipId: host.membershipId, hostUserId: host.userId, ...(i === lead ? { id, mainBookingId: null } : { id: randomUUID(), mainBookingId: id }) }))
  .sort((a, b) => (a.hostUserId < b.hostUserId ? -1 : 1))

// ── Group events (D-102) ─────────────────────────────────────────────────────────────────────────────

/** What a session's own row has for a guest, until its guests are counted. Reads properly after "with". */
const A_GROUP = 'a group'

/** Sessions of a group event that still have room, soonest first. `only` leaves out other hosts' sessions. */
async function openSessions(page: Pick<BookingPage, 'id' | 'places' | 'durationMinutes' | 'minNoticeMinutes'>, from: Date, to: Date, now: Date, only?: string[]) {
  if (!page.places) return []
  const db = adminDb()
  const earliest = new Date(Math.max(from.getTime(), now.getTime() + page.minNoticeMinutes * 60_000))
  const sessions = await db.select({ id: bookings.id, start: bookings.startsAt, end: bookings.endsAt, host: bookings.hostMembershipId, hostUserId: bookings.hostUserId, places: bookings.places }).from(bookings)
    .where(and(eq(bookings.bookingPageId, page.id), isNotNull(bookings.places), only && inArray(bookings.hostMembershipId, only), holding(now), between(bookings.startsAt, earliest, to))).orderBy(bookings.startsAt, bookings.createdAt)
  if (!sessions.length) return []
  const counts = await db.select({ id: bookings.sessionId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(inArray(bookings.sessionId, sessions.map((s) => s.id)), holding(now))).groupBy(bookings.sessionId)
  const taken = new Map(counts.map((c) => [c.id, c.n]))
  return sessions
    .map((s) => ({ ...s, left: page.places! - (taken.get(s.id) ?? 0) }))
    // The host may have changed the length since.
    .filter((s) => s.left > 0 && s.end.getTime() - s.start.getTime() === page.durationMinutes * 60_000)
}

/** A group event's times (D-102): sessions with room, and times the host is free to start a new one. `left` is how many places each has. */
export async function groupStarts(page: PageToBook, from: Date, to: Date, now = new Date(), opts: PageStartOptions = {}): Promise<SlotsResult & { left: Map<number, number> }> {
  const [fresh, sessions] = await Promise.all([availableStarts(page, from, to, now, opts), openSessions(page, from, to, now, opts.hosts)])
  const left = new Map(fresh.starts.map((s) => [s.getTime(), page.places ?? 1]))
  // Guests join a session that's already on before anyone starts another.
  for (const s of sessions) left.set(s.start.getTime(), s.left)
  const starts = [...left.keys()].sort((a, b) => a - b).map((t) => new Date(t))
  return { starts, left, calendarUnavailable: starts.length === 0 && fresh.calendarUnavailable }
}

/** Saves something in one go, once it's sure they can have it: a code they're using is still good (D-171). */
type Within = (db: Exec, save: (tx: Exec) => Promise<unknown>) => Promise<unknown>

/**
 * Gives a guest a place at a group event: in the session at that time if there's one with room, or in a new one if
 * a host is free. The database has the last word on both, so when someone else gets there first it looks again.
 */
async function takePlace(page: PageToBook & { places: number }, start: Date, now: Date, meeting: Omit<typeof bookings.$inferInsert, 'guestName' | 'hostMembershipId' | 'hostUserId'>, guest: Pick<typeof bookings.$inferInsert, 'guestName'> & Partial<typeof bookings.$inferInsert>, only: string[] | undefined, within: Within): Promise<{ host: string } | { reason: 'taken' | 'calendar' }> {
  const db = adminDb()
  // The guest hears from us, never from the host's calendar, which would show everyone who else is coming.
  const place = (sessionId: string, host: { membershipId: string; userId: string }) => ({ ...meeting, ...guest, sessionId, hostMembershipId: host.membershipId, hostUserId: host.userId, guestInvite: 'file' as const })
  let problem: 'taken' | 'calendar' = 'taken'
  for (let go = 0; go < 3; go++) {
    // Places held by guests who never finished paying are free again.
    await db.update(bookings).set({ status: 'expired' }).where(and(eq(bookings.bookingPageId, page.id), eq(bookings.startsAt, start), lapsed(now)))
    const [session] = await openSessions(page, start, start, now, only)
    if (session) {
      try {
        await within(db, async (tx) => {
          if (session.places !== page.places) await tx.update(bookings).set({ places: page.places }).where(eq(bookings.id, session.id))
          await tx.insert(bookings).values(place(session.id, { membershipId: session.host, userId: session.hostUserId }))
        })
        return { host: session.host }
      } catch (error) {
        if (isOverlap(error)) continue
        throw error
      }
    }
    const check = await availableStarts(page, start, start, now, { hosts: only })
    const free = freeTeams(check, start)
    problem = check.calendarUnavailable ? 'calendar' : 'taken'
    // Someone may have started a session here since we looked for one.
    if (!free.length) continue
    const sessionId = randomUUID()
    const host = await giveToHosts(page, free, start, now, (tx, hosts, lead, where) => within(tx, async (own) => {
      await own.insert(bookings).values(rowsFor(hosts, lead, sessionId).map((row) => ({ ...meeting, ...where, ...row, guestName: A_GROUP, guestInvite: 'file' as const, places: row.mainBookingId ? null : page.places })))
      await own.insert(bookings).values(place(sessionId, hosts[lead]))
    }))
    if (host) return { host }
  }
  return { reason: problem }
}

/**
 * Books a call if the time is still open. Free calls are confirmed at once. Paid calls hold the time
 * and send the guest to Stripe Checkout on the business's own account; payment confirms the booking.
 * Where the host says yes first, it's a request that holds the time, and nobody pays yet (D-105).
 */
export async function bookCall(pub: PublicPage, input: GuestBookingInput, extras: GuestExtras, now = new Date()): Promise<BookResult> {
  const { addedBy, clientLinkId } = extras
  const page = addedBy ? hostRules(pub.page, addedBy.anyHours) : pub.page
  const chosen = addedBy ? addedBy.host : extras.host
  // Guests can only ask for someone the event type lets them choose.
  const person = page.guestPicks || extras.routed ? pub.hosts.find((h) => h.id === extras.host) : undefined
  if (extras.host && !addedBy && !person) return { ok: false, reason: 'taken' }
  const only = chosen ? [chosen] : undefined
  const start = new Date(input.start)
  const end = new Date(start.getTime() + page.durationMinutes * 60_000)
  const window = bookingWindow(page, now)
  if (start < window.from || start > window.to) return { ok: false, reason: 'taken' }

  const cut = extras.discount && page.priceCents !== null ? afterDiscount(page.priceCents, extras.discount) : null
  // A code can leave nothing to pay, and then it's booked like any free one.
  const price = cut ? cut.price || null : page.priceCents
  const paid = price !== null
  const account = paid ? await paymentAccount(pub.business.id) : null
  if (paid && !account) return { ok: false, reason: 'payments' }

  // The database allows a group event no requests, so its guests never get one.
  const approval = page.needsApproval && !page.places
  // A host who books it has already said yes.
  const asks = approval && !addedBy

  const db = adminDb()
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    // One booking counts once, however many people host it.
    .where(and(eq(bookings.bookingPageId, page.id), eq(bookings.guestEmail, input.email), isNull(bookings.mainBookingId), holding(now), gt(bookings.startsAt, now)))
  if (count >= MAX_UPCOMING_PER_GUEST && !addedBy && !clientLinkId) return { ok: false, reason: 'limit' }

  const meeting = {
    businessId: pub.business.id,
    bookingPageId: page.id,
    title: page.title,
    startsAt: start,
    endsAt: end,
    status: asks ? 'requested' as const : paid ? 'pending_payment' as const : 'confirmed' as const,
    holdExpiresAt: asks ? answerBy(start, now) : paid ? new Date(now.getTime() + HOLD_MINUTES * 60_000) : null,
    needsApproval: approval,
    approvedAt: approval && !asks ? now : null,
    refundCutoffHours: page.refundCutoffHours,
    cancelPolicy: page.cancelPolicy,
    locationType: page.locationType,
    locationDetail: page.locationDetail,
  }
  const guest = {
    guestName: input.name,
    guestEmail: input.email,
    guestPhone: input.phone || null,
    guestNotes: input.notes || null,
    guestTimezone: input.timezone || null,
    answers: extras.answers,
    otherGuests: extras.others ?? [],
    addedBy: addedBy?.userId ?? null,
  }
  const payment = { paymentStatus: paid ? 'pending' as const : 'not_required' as const, priceCents: price, stripeAccountId: account, ...(cut?.off ? { discountCodeId: extras.discount!.id, discountCents: cut.off } : {}) }
  const within: Within = (db, save) => (cut?.off ? takeUse(extras.discount!.id, db, save, now) : db.transaction(save))
  const bookingId = randomUUID()
  let hostMembershipId: string
  if (page.places) {
    let place: Awaited<ReturnType<typeof takePlace>>
    try {
      place = await takePlace({ ...page, places: page.places }, start, now, meeting, { id: bookingId, ...guest, ...payment }, only, within)
    } catch (error) {
      if (error instanceof CodeUsedUp) return { ok: false, reason: 'code' }
      throw error
    }
    if ('reason' in place) return { ok: false, reason: place.reason }
    hostMembershipId = place.host
  } else {
    const check = await availableStarts(page, start, start, now, { hosts: only })
    const free = freeTeams(check, start)
    if (free.length === 0) return { ok: false, reason: check.calendarUnavailable ? 'calendar' : 'taken' }
    const insert = (db: Exec, hosts: HostToBook[], lead: number, place: Place) => db.insert(bookings).values(rowsFor(hosts, lead, bookingId).map((row) => ({
      ...meeting,
      ...place,
      ...guest,
      ...row,
      // The guest pays, and is invited, once. The other hosts get a calendar file unless it's on their calendar.
      ...(row.mainBookingId ? { guestInvite: 'file' as const } : { ...payment, clientLinkId }),
    })))
    const save = async (db: Exec, hosts: HostToBook[], lead: number, place: Place): Promise<unknown> => (cut?.off ? takeUse(extras.discount!.id, db, (tx) => insert(tx, hosts, lead, place), now) : insert(db, hosts, lead, place))
    let host: string | null
    try {
      host = await giveToHosts(page, free, start, now, (tx, hosts, lead, place) => (clientLinkId ? takeSession(clientLinkId, tx, (own) => save(own, hosts, lead, place)) : save(tx, hosts, lead, place)))
    } catch (error) {
      if (error instanceof NoSessionsLeft) return { ok: false, reason: 'sessions' }
      if (error instanceof CodeUsedUp) return { ok: false, reason: 'code' }
      throw error
    }
    if (!host) return { ok: false, reason: 'taken' }
    hostMembershipId = host
  }

  if (asks) {
    await afterRequested(bookingId)
    return { ok: true, bookingId }
  }
  if (!paid) {
    await afterConfirmed(bookingId, addedBy?.together)
    return { ok: true, bookingId }
  }

  try {
    const pageUrl = `${siteUrl}${bookingPath(pub.business.slug, page.slug)}`
    const linkUrl = clientLinkId && clientLinkUrl(clientLinkId)
    const session = await createCheckout(
      { id: bookingId, businessId: pub.business.id, account: account!, email: input.email, priceCents: price, minutes: page.durationMinutes, businessName: pub.business.name, discount: cut?.off ? `${extras.discount!.code}: ${offText(extras.discount!)}` : undefined,
        name: `${page.title} with ${await namesOn(pub, bookingId, hostMembershipId)}` },
      { success: `${linkUrl && !extras.oneOff ? `${linkUrl}?booked=${bookingId}&` : `${pageUrl}/booked/${bookingId}?`}session_id={CHECKOUT_SESSION_ID}`, cancel: `${linkUrl ?? pageUrl}?payment=cancelled&hold=${bookingId}${extras.routed ? `&form=${extras.routed.token}` : person ? `&with=${personKey(person, pub.hosts)}` : ''}` },
      new Date(now.getTime() + CHECKOUT_MINUTES * 60_000),
      `checkout:${bookingId}`,
    )
    await db.update(bookings).set({ stripeCheckoutSessionId: session.id }).where(eq(bookings.id, bookingId))
    return { ok: true, bookingId, checkoutUrl: session.url!, priceCents: price }
  } catch (error) {
    await db.update(bookings).set({ status: 'expired' }).where(eq(bookings.id, bookingId))
    throw error
  }
}

/** Who's hosting, once it's known which of the people taking turns it is. */
async function namesOn(pub: PublicPage, bookingId: string, hostMembershipId: string) {
  // They're all named already, unless someone from a pool is among them.
  if (!pub.shared || (pub.page.needsEveryone && (pub.page.places || pub.hosts.every((h) => h.pool === null)))) return pub.hostName
  return listNames(await memberNames(await bookingHosts({ id: bookingId, hostMembershipId }))) || pub.business.name
}

/**
 * Stripe's payment page for one booking, on the business's own account. If they're on Free, Stripe passes us our
 * share of the payment (D-124).
 */
async function createCheckout(b: { id: string; businessId: string; account: string; email: string; priceCents: number; minutes: number; name: string; businessName: string; /** What a code took off, in words (D-171). */ discount?: string }, back: { success: string; cancel: string }, until: Date, idempotencyKey?: string) {
  const fee = feeCents(b.priceCents, (await workspacePlan(b.businessId)).limits.feePercent)
  return stripe().checkout.sessions.create(
    {
      mode: 'payment',
      customer_email: b.email,
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: b.priceCents, product_data: { name: b.name, description: [b.businessName, `${b.minutes} minutes`, b.discount].filter(Boolean).join(' · ') } } }],
      metadata: { booking_id: b.id },
      payment_intent_data: { metadata: { booking_id: b.id }, ...(fee ? { application_fee_amount: fee } : {}) },
      excluded_payment_method_types: [...SLOW_PAYMENTS],
      success_url: back.success,
      cancel_url: back.cancel,
      expires_at: Math.floor(until.getTime() / 1000),
    },
    { stripeAccount: b.account, ...(idempotencyKey ? { idempotencyKey } : {}) },
  )
}

/**
 * A guest left Stripe Checkout without paying: free the time now rather than when the hold ends. Anyone can ask for
 * this with a booking's ID, so not for a request the host accepted: that guest has until their deadline (D-105).
 */
export async function releaseHold(bookingId: string) {
  await adminDb().update(bookings).set({ status: 'expired' }).where(and(eq(bookings.id, bookingId), eq(bookings.status, 'pending_payment'), eq(bookings.needsApproval, false)))
}

/**
 * Marks a paid booking confirmed (from the Stripe webhook or the success page, whichever comes first).
 * `confirmed` is set only for the call that made the change, so follow-up work happens once. If the
 * money arrived for a booking that's no longer held (shouldn't happen: Checkout expires first),
 * `refundLate` says what to refund. No network calls here, so it's safe inside a transaction.
 */
export async function confirmPaidCheckout(sessionId: string, paymentIntentId: string | null, db: Exec = adminDb(), now = new Date()): Promise<{ confirmed?: string; refundLate?: { bookingId: string; paymentIntentId: string; account: string } }> {
  const [row] = await db
    .update(bookings)
    .set({ status: 'confirmed', paymentStatus: 'paid', stripePaymentIntentId: paymentIntentId, holdExpiresAt: null, paidAt: now,
      // It may be days since they asked, so reminders count from today (D-104, D-105).
      reminderMinutes: sql`case when ${bookings.needsApproval} then greatest(0, ceil(extract(epoch from ${bookings.startsAt} - ${now.toISOString()}::timestamptz) / 60))::int else ${bookings.reminderMinutes} end` })
    .where(and(eq(bookings.stripeCheckoutSessionId, sessionId), eq(bookings.status, 'pending_payment'),
      // A place needs its group session to still be on (D-102).
      or(isNull(bookings.sessionId), sql`exists (select 1 from public.bookings s where s.id = ${bookings.sessionId} and s.status in ('confirmed', 'pending_payment'))`)))
    .returning({ id: bookings.id })
  if (row) return { confirmed: row.id }
  const [late] = await db.select().from(bookings).where(eq(bookings.stripeCheckoutSessionId, sessionId)).limit(1)
  if (late && late.status !== 'confirmed' && late.paymentStatus === 'pending' && paymentIntentId && late.stripeAccountId) {
    return { refundLate: { bookingId: late.id, paymentIntentId, account: late.stripeAccountId } }
  }
  return {}
}

/** Runs the follow-up of confirmPaidCheckout once its database change is committed. */
export async function afterPaidCheckout(result: Awaited<ReturnType<typeof confirmPaidCheckout>>) {
  if (result.confirmed) {
    await afterConfirmed(result.confirmed)
    await recordStripeFee(result.confirmed)
  }
  if (result.refundLate) await refund(result.refundLate.bookingId, result.refundLate.paymentIntentId, result.refundLate.account)
}

/**
 * Stores Stripe's fee for a paid call (D-074), read from the charge's balance transaction on the
 * business's own account. If they were on Free, it includes our share (D-124). Best effort: the booking stands whether or not the fee can be read.
 */
export async function recordStripeFee(bookingId: string) {
  try {
    const db = adminDb()
    const [b] = await db.select({ intent: bookings.stripePaymentIntentId, account: bookings.stripeAccountId, fee: bookings.stripeFeeCents }).from(bookings).where(eq(bookings.id, bookingId)).limit(1)
    if (!b?.intent || !b.account || b.fee !== null) return false
    const intent = await stripe().paymentIntents.retrieve(b.intent, { expand: ['latest_charge.balance_transaction'] }, { stripeAccount: b.account })
    const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null
    const transaction = charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null
    if (!transaction) return false
    await db.update(bookings).set({ stripeFeeCents: transaction.fee }).where(and(eq(bookings.id, bookingId), isNull(bookings.stripeFeeCents)))
    return true
  } catch (error) {
    report('Reading the Stripe fee failed', error instanceof Error ? error.message : 'unknown error', KEEPS_FAILING)
    return false
  }
}

export async function expireCheckout(sessionId: string, db: Exec = adminDb()) {
  await db.update(bookings).set({ status: 'expired' }).where(and(eq(bookings.stripeCheckoutSessionId, sessionId), eq(bookings.status, 'pending_payment')))
}

/** For the success page: if Stripe says it's paid but the webhook hasn't landed yet, confirm now. */
export async function syncCheckout(bookingId: string, sessionId: string) {
  const [b] = await adminDb().select().from(bookings).where(eq(bookings.id, bookingId)).limit(1)
  if (!b || b.status !== 'pending_payment' || b.stripeCheckoutSessionId !== sessionId || !b.stripeAccountId) return
  const session = await stripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: b.stripeAccountId })
  if (session.payment_status !== 'paid') return
  const paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null)
  await afterPaidCheckout(await confirmPaidCheckout(sessionId, paymentIntent))
}

// ── After confirmation: calendar and emails ──────────────────────────────────────────────────────────

/**
 * The group session a booking is, or is part of (D-102): how many places it has and who has them. After the host
 * calls it off, it's who was coming.
 */
async function groupOf(b: Booking) {
  const id = b.sessionId ?? (b.guestEmail ? null : (b.mainBookingId ?? b.id))
  if (!id) return null
  const rows = await adminDb().select().from(bookings).where(or(eq(bookings.id, id), and(eq(bookings.sessionId, id), inArray(bookings.status, ['confirmed', 'cancelled'])))).orderBy(bookings.createdAt, bookings.id)
  const session = rows.find((r) => r.id === id)
  if (!session?.places) return null
  const off = session.status === 'cancelled'
  return { id, places: session.places, guests: rows.filter((r) => r.id !== id && (off ? r.cancelledAt?.getTime() === session.cancelledAt?.getTime() : r.status === 'confirmed')) }
}

const people = (n: number) => `${n} ${n === 1 ? 'guest' : 'guests'}`
/** The session itself, or another host's row for it, rather than one guest's place. */
const isWholeGroup = (c: Ctx) => c.group !== null && !c.booking.sessionId

/** Everyone who booked: usually one guest, or each guest of a group session. One that fails doesn't stop the rest. */
async function eachGuest(c: Ctx, run: (guest: Ctx, email: string) => Promise<unknown>) {
  if (!isWholeGroup(c)) {
    if (c.booking.guestEmail) await run(c, c.booking.guestEmail)
    return
  }
  await inBatches(c.group!.guests, async ({ id }) => {
    const guest = await context(id)
    if (guest?.booking.guestEmail) await run(guest, guest.booking.guestEmail)
  })
}

/** A few at a time. One that fails doesn't stop the rest. */
async function inBatches<T extends { id: string }>(all: T[], run: (one: T) => Promise<unknown>) {
  for (let i = 0; i < all.length; i += 3) {
    await Promise.all(all.slice(i, i + 3).map(async (one) => {
      try {
        await run(one)
      } catch (error) {
        report(`Finishing a change to booking ${one.id} failed`, error)
      }
    }))
  }
}

async function context(bookingId: string) {
  const [row] = await adminDb()
    .select({
      booking: bookings,
      business: { id: businesses.id, kind: businesses.kind, name: businesses.name, slug: businesses.slug, timezone: businesses.timezone, logoPath: businesses.logoPath, brandColor: businesses.brandColor },
      hostName: profiles.fullName,
      hostEmail: profiles.email,
      hostPhoto: profiles.avatarPath,
      lengths: bookingPages.lengths,
      reminderNote: bookingPages.reminderNote,
      page: { slug: bookingPages.slug, active: bookingPages.active, archivedAt: bookingPages.archivedAt, forClientLink: bookingPages.forClientLink },
      // Several people can host together (D-095). The main host comes first.
      hostNames: sql<(string | null)[] | null>`(
        select array_agg(p.full_name order by b.main_booking_id nulls first, p.full_name)
        from public.bookings b join public.memberships m on m.id = b.host_membership_id join public.profiles p on p.id = m.user_id
        where coalesce(${bookings.sessionId}, ${bookings.mainBookingId}, ${bookings.id}) in (b.id, b.main_booking_id))`,
    })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(memberships, eq(memberships.id, bookings.hostMembershipId))
    .leftJoin(profiles, eq(profiles.id, memberships.userId))
    .leftJoin(bookingPages, eq(bookingPages.id, bookings.bookingPageId))
    .where(eq(bookings.id, bookingId))
    .limit(1)
  if (!row) return row
  const [{ limits }, link] = await Promise.all([workspacePlan(row.booking.businessId), row.booking.clientLinkId ? clientLink(row.booking.clientLinkId) : null])
  return { ...row, group: await groupOf(row.booking), sessions: link?.oneOff ? null : link, oneOff: Boolean(link?.oneOff), hosts: listNames((row.hostNames ?? []).filter((name) => name !== null)) || row.business.name, hideBranding: limits.hideBranding, color: limits.brandColor ? row.business.brandColor : null }
}

type Ctx = NonNullable<Awaited<ReturnType<typeof context>>>

/** The guest's time zone, unless it's one we can't use: bookings from before D-077 weren't checked. */
const guestZone = (b: Booking) => (b.guestTimezone && isTimeZone(b.guestTimezone) ? b.guestTimezone : null)

const HOST_SENDS_LINK = 'Video call. You send the link.'
/** Where a host sees a booking once they're signed in. */
const hostUrl = (bookingId: string) => `${siteUrl}/app/bookings/${bookingId}`

function details(c: Ctx, forGuest: boolean): CallDetails {
  const b = c.booking
  return {
    businessName: c.business.name,
    title: b.title,
    hostName: c.hosts,
    guestName: isWholeGroup(c) ? people(c.group!.guests.length) : b.guestName,
    start: b.startsAt,
    end: b.endsAt,
    // Only worth saying when there were others to choose from.
    lengthMinutes: parseLengths(c.lengths).length ? minutesOf(b) : undefined,
    timeZone: (forGuest ? guestZone(b) : null) ?? c.business.timezone,
    others: b.otherGuests,
    location: forGuest ? guestMeetingDetail(b, c.hosts) : hostSendsLink(b) ? HOST_SENDS_LINK : (b.locationDetail ?? b.meetingError),
    hostSendsLink: hostSendsLink(b),
    manageUrl: forGuest ? manageUrl(b.id) : undefined,
    cancelOnly: cancelOnlyFor(b),
    cancelPolicy: forGuest ? b.cancelPolicy : undefined,
    paymentLine: b.paymentStatus === 'paid' && b.priceCents ? `${formatCents(b.priceCents)} paid${b.discountCents ? `, with ${formatCents(b.discountCents)} off` : ''}` : undefined,
    // The only host on a personal account is its owner.
    ...senderMark({ ...c.business, photoPath: c.hostPhoto }),
    color: c.color,
    hideBranding: c.hideBranding,
    calendarFile: forGuest ? guestGetsFile(c.booking) : hostGetsFile(c.booking),
    sessions: c.sessions && !c.sessions.endedAt && !isOver(c.sessions) ? { left: c.sessions.left, total: c.sessions.total, url: forGuest ? clientLinkUrl(c.sessions.id) : undefined } : undefined,
    oneOff: c.oneOff,
  }
}

// ── Calendar files (D-087) ───────────────────────────────────────────────────────────────────────────

/** Guests are invited by the host's calendar or get a file from us, never both, or the booking would be on their calendar twice. */
const guestGetsFile = (b: Booking) => b.guestInvite === 'file'
/** A host whose own calendar has the booking, or is due to get it, needs no file. */
const hostGetsFile = (b: Booking) => b.guestInvite === 'file' && !b.hostEventId && !b.calendarSyncError

/** What the booking is called on the host's calendar. */
const hostSummary = (c: Ctx) => (isWholeGroup(c) ? `${c.booking.title} (${c.group!.guests.length} of ${c.group!.places})` : `${c.booking.title} with ${c.booking.guestName}`)

function calendarEntry(c: Ctx, forGuest: boolean): CalendarEntry {
  const b = c.booking
  const manage = forGuest ? manageUrl(b.id) : undefined
  return {
    bookingId: b.id,
    createdAt: b.createdAt,
    start: b.startsAt,
    end: b.endsAt,
    summary: forGuest ? `${b.title} with ${c.hosts}` : hostSummary(c),
    description: forGuest ? [`Booked with ${c.business.name}.`, ...(manage ? [`${changeLabel(cancelOnlyFor(b))}: ${manage}`] : [])].join('\n') : eventDescription(c),
    location: forGuest ? guestMeetingDetail(b, c.hosts) : hostSendsLink(b) ? HOST_SENDS_LINK : b.locationDetail,
    organizer: { name: c.hostName ?? c.business.name, email: c.hostEmail, sentBy: EMAIL_SENDER },
    attendee: forGuest && b.guestEmail ? { name: b.guestName, email: b.guestEmail } : null,
  }
}

const attach = (message: EmailMessage, file: CalendarAttachment | false): EmailMessage => (file ? { ...message, attachments: [file] } : message)
const guestFile = (c: Ctx, method: CalendarMethod, at: Date) => guestGetsFile(c.booking) && calendarAttachment(calendarEntry(c, true), method, at)
const hostFile = (c: Ctx, method: CalendarMethod, at: Date) => hostGetsFile(c.booking) && calendarAttachment(calendarEntry(c, false), method, at)

/**
 * Tells the people a guest is bringing (D-101). They always hear from us rather than the host's calendar, with a
 * file for their own calendar, and never get the link to change the booking.
 */
async function emailOthers(c: Ctx, kind: Parameters<typeof invitedEmail>[1], key: string, at: Date) {
  const b = c.booking
  if (!b.otherGuests.length) return
  const message = invitedEmail({ ...details(c, true), manageUrl: undefined, sessions: undefined, calendarFile: true }, kind)
  const entry = { ...calendarEntry(c, true), description: `Booked with ${c.business.name} by ${b.guestName}.` }
  await Promise.all(b.otherGuests.map((email, i) => sendEmail(email, attach(message, calendarAttachment({ ...entry, attendee: { name: email, email } }, kind === 'cancelled' ? 'cancel' : 'request', at)), { replyTo: c.hostEmail, idempotencyKey: `other-${key}:${i}`, booking: b })))
}

/** The host's calendar didn't invite the guest, so their emails carry a file from now on, even if it can be reached later. */
async function settleGuestInvite(bookingId: string) {
  await adminDb().update(bookings).set({ guestInvite: 'file' })
    .where(and(eq(bookings.id, bookingId), isNull(bookings.guestInvite), isNull(bookings.hostEventId), isNotNull(bookings.guestEmail)))
}

/** For the guest to download. Null once it's cancelled. */
export async function guestCalendarFile(bookingId: string, now = new Date()) {
  const c = await context(bookingId)
  return c?.booking.status === 'confirmed' ? calendarFile(calendarEntry(c, true), 'publish', now) : null
}

/** With several hosts, only the main host's event makes the link (D-095). */
const makesMeetLink = (b: Booking) => b.locationType === 'google_meet' && !b.mainBookingId

const contact = (g: Booking) => `${g.guestName}${g.guestEmail ? ` <${g.guestEmail}>` : ''}`

function eventDescription(c: Ctx) {
  const b = c.booking
  const lines = [`Booked through schedulefa.st (${c.business.name}).`]
  if (isWholeGroup(c)) lines.push(`${c.group!.guests.length} of ${c.group!.places} places taken:`, ...c.group!.guests.map((g) => `${contact(g)}${g.guestPhone ? `, ${g.guestPhone}` : ''}`))
  else lines.push(`Guest: ${contact(b)}`)
  if (b.otherGuests.length) lines.push(`Also invited: ${b.otherGuests.join(', ')}`)
  if (b.guestPhone) lines.push(`Phone: ${b.guestPhone}`)
  if ((c.hostNames?.length ?? 0) > 1) lines.push(`Hosts: ${c.hosts}`)
  // Google shows an event's own Meet link by itself.
  if (b.locationDetail && !makesMeetLink(b)) lines.push(`Where: ${b.locationDetail}`)
  for (const a of b.answers) lines.push(`${a.label}: ${formatAnswer(a.value)}`)
  if (b.guestNotes) lines.push('', `Note from ${b.guestName}:`, b.guestNotes)
  if (b.paymentStatus === 'paid' && b.priceCents) lines.push('', `Paid ${formatCents(b.priceCents)} by card.`)
  return lines.join('\n')
}

const meetingFor = (b: Booking, timeZone: string) => ({ topic: b.places ? b.title : `${b.title} with ${b.guestName}`, start: b.startsAt, durationMinutes: Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000), timeZone })

// ── Trying again (D-092, D-109) ──────────────────────────────────────────────────────────────────────
// Calendars and Zoom can be out of reach for a while. The booking stands, and the 15-minute job has another
// go at whatever it still needs there, further apart each time, until the booking is over.

const RETRY_FIRST_MS = 15 * 60_000
const RETRY_LONGEST_MS = 12 * 3600_000
const RETRIES_PER_RUN = 50
const RETRY_RUN_MS = 30_000

const nextTry = (attempts: number, now: Date) => new Date(now.getTime() + Math.min(RETRY_FIRST_MS * 2 ** attempts, RETRY_LONGEST_MS))

/** When to try next, or straight away if the booking was moved, cancelled or handed over while we were busy. */
function unlessChanged(b: Booking, at: Date | null) {
  const same = and(eq(bookings.status, b.status), eq(bookings.startsAt, b.startsAt), eq(bookings.hostUserId, b.hostUserId))
  return sql`case when ${same} then ${at?.toISOString() ?? null}::timestamptz else now() end`
}

const isOff = (b: Booking) => b.status === 'cancelled' || b.status === 'expired'

/** `claim` keeps runs that overlap from both doing one, and makes it due again soon if this run is cut off. `work` says whether it went through. */
async function retryEach(waiting: { id: string }[], due: SQL | undefined, claim: Partial<typeof bookings.$inferInsert>, work: (c: Ctx) => Promise<boolean>) {
  const result = { fixed: 0, failed: 0 }
  const stopAt = Date.now() + RETRY_RUN_MS
  for (const { id } of waiting) {
    if (Date.now() > stopAt) break
    const [claimed] = await adminDb().update(bookings).set(claim).where(and(eq(bookings.id, id), due)).returning({ id: bookings.id })
    const c = claimed && await context(id)
    if (!c) continue
    if (await work(c)) result.fixed++
    else result.failed++
  }
  return result
}

// ── Zoom ─────────────────────────────────────────────────────────────────────────────────────────────

const ZOOM_SETTLED = { meetingError: null, zoomAttempts: 0, zoomRetryAt: null }

const zoomAgain = (b: Booking, problem: string, now: Date) => ({ meetingError: problem, zoomAttempts: b.zoomAttempts + 1, zoomRetryAt: nextTry(b.zoomAttempts, now) })

/** Records how a Zoom change went, as `saveCalendar` does for the calendar. */
const saveZoom = (b: Booking, values: Partial<typeof bookings.$inferInsert> & { zoomRetryAt: Date | null }, when?: SQL) =>
  adminDb().update(bookings).set({ ...values, zoomRetryAt: unlessChanged(b, values.zoomRetryAt) }).where(and(eq(bookings.id, b.id), when)).returning({ id: bookings.id })

/**
 * Zoom pages (D-038): a meeting on the host's own Zoom account, whose link becomes the booking's location.
 * If Zoom can't be reached the booking still stands; the host sees that the link is missing.
 */
async function addZoomMeeting(c: Ctx, now = new Date()) {
  const b = c.booking
  if (b.locationType !== 'zoom' || b.zoomMeetingId || b.mainBookingId) return
  const stillWithout = and(isNull(bookings.zoomMeetingId), eq(bookings.hostUserId, b.hostUserId))
  try {
    const meeting = await createZoomMeeting(b.hostUserId, { ...meetingFor(b, c.business.timezone), agenda: `Booked through schedulefa.st (${c.business.name}).` })
    const [saved] = await saveZoom(b, { ...ZOOM_SETTLED, zoomMeetingId: meeting.id, locationDetail: meeting.joinUrl }, stillWithout)
    // The first two guests of a group can get here together. They share the meeting that was saved first.
    if (!saved) await deleteZoomMeeting(b.hostUserId, meeting.id)
  } catch (error) {
    report('Creating the Zoom meeting failed', error, KEEPS_FAILING)
    const connection = await getZoomConnection(b.hostUserId)
    // Once they've reconnected, it's made. Someone who never connected Zoom sends their own link.
    await saveZoom(b, connection ? zoomAgain(b, connection.status === 'active' ? NO_ZOOM_LINK.waiting : NO_ZOOM_LINK.reconnect, now) : { ...ZOOM_SETTLED, meetingError: NO_ZOOM_LINK.notConnected }, stillWithout)
  }
}

/** Brings the booking's Zoom meeting up to date with its new time. One the host deleted in Zoom is replaced, with a new link. */
async function moveZoomMeeting(c: Ctx, now = new Date()) {
  const b = c.booking
  if (!b.zoomMeetingId) return
  try {
    if (await updateZoomMeeting(b.hostUserId, b.zoomMeetingId, meetingFor(b, c.business.timezone)) === false) {
      const [without] = await adminDb().update(bookings).set({ zoomMeetingId: null, locationDetail: null }).where(and(eq(bookings.id, b.id), eq(bookings.zoomMeetingId, b.zoomMeetingId))).returning()
      if (without) await addZoomMeeting({ ...c, booking: without }, now)
    } else if (b.zoomRetryAt || b.meetingError) await saveZoom(b, ZOOM_SETTLED)
  } catch (error) {
    report('Moving the Zoom meeting failed', error, KEEPS_FAILING)
    await saveZoom(b, zoomAgain(b, 'We couldn’t change the time in Zoom. We’ll keep trying. The link still works.', now))
  }
}

/** Deletes a cancelled booking's Zoom meeting. */
async function removeZoomMeeting(b: Booking, now = new Date()) {
  if (!b.zoomMeetingId && !b.zoomRetryAt) return
  try {
    if (b.zoomMeetingId) await deleteZoomMeeting(b.hostUserId, b.zoomMeetingId)
    if (b.zoomRetryAt || b.meetingError) await saveZoom(b, ZOOM_SETTLED)
  } catch (error) {
    report('Deleting the Zoom meeting failed', error, KEEPS_FAILING)
    await saveZoom(b, zoomAgain(b, 'We couldn’t delete this booking’s Zoom meeting. We’ll keep trying.', now))
  }
}

/**
 * Has another go at Zoom changes that didn't go through (D-109): making, moving or deleting a booking's meeting,
 * whichever it needs now. A guest who was told their link would follow is emailed it.
 */
export async function retryZoomChanges(now = new Date()) {
  const due = and(lte(bookings.zoomRetryAt, now), gt(bookings.endsAt, now))
  const waiting = await adminDb().select({ id: bookings.id }).from(bookings)
    .innerJoin(zoomConnections, and(eq(zoomConnections.userId, bookings.hostUserId), eq(zoomConnections.status, 'active')))
    .where(due).orderBy(bookings.zoomRetryAt).limit(RETRIES_PER_RUN)
  return retryEach(waiting, due, { zoomRetryAt: new Date(now.getTime() + RETRY_FIRST_MS) }, async (c) => {
    if (isOff(c.booking)) await removeZoomMeeting(c.booking, now)
    else if (c.booking.zoomMeetingId) await moveZoomMeeting(c, now)
    else await addZoomMeeting(c, now)
    const after = await context(c.booking.id)
    if (after && !isOff(after.booking) && after.booking.locationDetail && after.booking.locationDetail !== c.booking.locationDetail) {
      await moveInCalendar(after, now)
      await emailLateLink(after)
    }
    return !after?.booking.zoomRetryAt
  })
}

// ── The host's calendar ──────────────────────────────────────────────────────────────────────────────

/** What to call the calendar a booking is on, or was going to. */
const calendarName = (spot: Spot | null) => (spot ? PROVIDER_NAMES[spot.account.provider] : 'your calendar')
const CALENDAR_SETTLED = { calendarSyncError: null, calendarAttempts: 0, calendarRetryAt: null }

/** A change that didn't go through gets another go later, further apart each time (D-092). */
const tryAgain = (b: Booking, problem: string, now: Date) => ({
  calendarSyncError: `${problem} We’ll keep trying.`,
  calendarAttempts: b.calendarAttempts + 1,
  calendarRetryAt: nextTry(b.calendarAttempts, now),
})

/** Records how a calendar change went. If the booking was moved or cancelled meanwhile, the calendar is due another go. */
async function saveCalendar(b: Booking, values: Partial<typeof bookings.$inferInsert> & { calendarRetryAt: Date | null }) {
  await adminDb().update(bookings).set({ ...values, calendarRetryAt: unlessChanged(b, values.calendarRetryAt) }).where(eq(bookings.id, b.id))
}

/**
 * Has another go at calendar changes that didn't go through (D-092): adding, moving or removing a booking, whichever it
 * needs now. Bookings that are over are left alone, and so are people who have to connect that account again first.
 */
export async function retryCalendarChanges(now = new Date()) {
  const due = and(lte(bookings.calendarRetryAt, now), gt(bookings.endsAt, now), sql`exists (
    select 1 from public.calendar_accounts a where a.user_id = ${bookings.hostUserId} and a.status = 'active' and (
      a.id = coalesce(${bookings.calendarAccountId}, a.id) or ${bookings.hostEventId} is null
      or (${bookings.status} = 'confirmed' and not exists (select 1 from public.calendar_accounts x where x.id = ${bookings.calendarAccountId}))))`)
  const waiting = await adminDb().select({ id: bookings.id }).from(bookings)
    .where(due).orderBy(bookings.calendarRetryAt).limit(RETRIES_PER_RUN)
  return retryEach(waiting, due, { calendarRetryAt: new Date(now.getTime() + RETRY_FIRST_MS) }, async (c) => {
    if (isOff(c.booking)) await removeFromCalendar(c.booking, now)
    else if (c.booking.hostEventId) await moveInCalendar(c, now)
    else await addToCalendar(c, now)
    const after = await context(c.booking.id)
    if (after && !c.booking.locationDetail && makesMeetLink(after.booking) && after.booking.locationDetail) await emailLateLink(after)
    return !after?.booking.calendarRetryAt
  })
}

/** The guest was told their link would follow, and the host may be about to send one. */
async function emailLateLink(c: Ctx, except?: string) {
  const b = c.booking
  const kind = b.locationType === 'zoom' ? 'Zoom' : 'Google Meet'
  // A Zoom meeting that had to be replaced can bring a second late link.
  const once = b.zoomMeetingId ? `:${b.zoomMeetingId}` : ''
  await eachGuest(c, async (g, email) => {
    if (g.booking.id === except) return
    await sendEmail(email, attach(guestMeetingLink(details(g, true)), guestFile(g, 'request', new Date())), { replyTo: c.hostEmail, idempotencyKey: `link:${g.booking.id}${once}`, booking: g.booking })
    await emailOthers(g, 'link', `link:${g.booking.id}${once}`, new Date())
  })
  if (c.hostEmail) await sendEmail(c.hostEmail, hostMeetingLink(details(c, false), kind), { replyTo: b.guestEmail, idempotencyKey: `host-link:${b.id}${once}`, booking: b })
  await forExtraHosts(b.id, async (other) => {
    await moveInCalendar(other)
    if (other.hostEmail) await sendEmail(other.hostEmail, hostMeetingLink(details(other, false), kind), { replyTo: b.guestEmail, idempotencyKey: `host-link:${other.booking.id}${once}`, booking: other.booking })
  })
}

/** Does something for each of a booking's other hosts (D-095), a few at a time. One that fails doesn't stop the rest. */
async function forExtraHosts(bookingId: string, run: (c: Ctx) => Promise<void>) {
  const others = await extraHosts(bookingId)
  for (let i = 0; i < others.length; i += 3) {
    await Promise.all(others.slice(i, i + 3).map(async ({ id }) => {
      try {
        const c = await context(id)
        if (c) await run(c)
      } catch (error) {
        report(`Updating a host of booking ${bookingId} failed`, error)
      }
    }))
  }
}

/** The booking as an event on the host's calendar. */
const eventFor = (c: Ctx) => ({
  summary: hostSummary(c),
  description: eventDescription(c),
  location: makesMeetLink(c.booking) ? undefined : (c.booking.locationDetail ?? undefined),
  start: c.booking.startsAt,
  end: c.booking.endsAt,
  timeZone: guestZone(c.booking) ?? c.business.timezone,
  // Someone who already got a calendar file from us isn't invited again.
  attendees: c.booking.guestEmail && c.booking.guestInvite !== 'file' ? [{ email: c.booking.guestEmail, displayName: c.booking.guestName }] : [],
  bookingId: c.booking.id,
  notify: true,
})

/**
 * Puts a booking on the host's calendar, if they've connected one. A Google Meet booking (D-078) gets its link from that
 * event, and the link becomes the booking's location. If it can't be made the booking still stands, and the host is told
 * to send a link themselves.
 */
async function addToCalendar(c: Ctx, now = new Date()) {
  const b = c.booking
  const meet = makesMeetLink(b)
  let spot: Spot | null = null
  const later = () => tryAgain(b, `We couldn’t add this booking to ${calendarName(spot)}.`, now)
  try {
    spot = spotFor(await accountsOf(b.hostUserId), (await hostContext(b.hostMembershipId))?.destination, meet)
    if (spot?.account.status !== 'active') {
      // Once they've reconnected, it's added.
      await saveCalendar(b, { ...(spot ? later() : CALENDAR_SETTLED), ...(meet ? { meetingError: NO_MEET_LINK.notConnected } : {}) })
      return
    }
    // Only Google can make one.
    const link = meet && spot.account.provider === 'google'
    const event = await createEvent(spot, { ...eventFor(c), meet: link })
    await saveCalendar(b, {
      ...CALENDAR_SETTLED,
      calendarAccountId: spot.account.id,
      hostCalendarId: spot.calendarId,
      hostEventId: event.id,
      guestInvite: event.alreadyInvited ? 'google' : (b.guestInvite ?? (b.guestEmail ? 'google' : null)),
      ...(meet ? (event.meetUrl ? { locationDetail: event.meetUrl, meetingError: null } : { meetingError: link ? NO_MEET_LINK.failed : NO_MEET_LINK.notConnected }) : {}),
    })
  } catch (error) {
    report('Adding a booking to the host’s calendar failed', error, KEEPS_FAILING)
    // It may have been added without our hearing back, so remember where.
    await saveCalendar(b, { ...later(), ...(spot ? { calendarAccountId: spot.account.id, hostCalendarId: spot.calendarId } : {}), ...(meet ? { meetingError: NO_MEET_LINK.waiting } : {}) })
  }
}

/** Brings the booking's event up to date with its new time. */
async function moveInCalendar(c: Ctx, now = new Date()) {
  const b = c.booking
  if (!b.hostEventId || !b.hostCalendarId) return
  let spot: Spot | null = null
  try {
    const accounts = await accountsOf(b.hostUserId)
    spot = spotOf(accounts, b)
    // They've disconnected that account. If they use another now, that's where it belongs.
    if (!spot && accounts.length) return await addToCalendar(c, now)
    if (!spot) throw new CalendarDisconnected('Its calendar isn’t connected any more')
    if (await updateEvent(spot, b.hostEventId, eventFor(c)) === false) await addToCalendar(c, now)
    else if (b.calendarRetryAt || b.calendarSyncError) await saveCalendar(b, CALENDAR_SETTLED)
  } catch (error) {
    if (!(error instanceof CalendarDisconnected)) report('Moving a booking in the host’s calendar failed', error, KEEPS_FAILING)
    await saveCalendar(b, tryAgain(b, `We couldn’t move this booking in ${calendarName(spot)}.`, now))
  }
}

/** Takes a cancelled booking off the host's calendar. */
async function removeFromCalendar(b: Booking, now = new Date()) {
  let spot: Spot | null = null
  try {
    // One we never heard back about may be there too.
    if (b.hostCalendarId && (b.hostEventId || b.calendarRetryAt)) {
      spot = spotOf(await accountsOf(b.hostUserId), b)
      if (spot) await deleteEvent(spot, b.hostEventId, b.id, true)
      else if (b.hostEventId) throw new CalendarDisconnected('Its calendar isn’t connected any more')
    }
    if (b.calendarRetryAt || b.calendarSyncError) await saveCalendar(b, CALENDAR_SETTLED)
  } catch (error) {
    if (!(error instanceof CalendarDisconnected)) report('Removing a cancelled booking from the host’s calendar failed', error, KEEPS_FAILING)
    await saveCalendar(b, tryAgain(b, `We couldn’t remove this booking from ${calendarName(spot)}.`, now))
  }
}

/** Makes the booking's meeting link and puts it on the host's calendar. Returns the booking as it is afterwards. */
async function setUpMeeting(c: Ctx): Promise<Ctx> {
  const { id, locationType } = c.booking
  // The Zoom link comes first, so the calendar invitation and emails include it.
  await addZoomMeeting(c)
  const linked = locationType === 'zoom' ? ((await context(id)) ?? c) : c
  await addToCalendar(linked)
  await settleGuestInvite(id)
  // The calendar event may have brought a Google Meet link, and decides who gets a calendar file.
  return (await context(id)) ?? linked
}

/** What the guest told the host, for the host's emails. */
const guestAnswers = (b: Booking): [string, string][] => [
  ...(b.guestPhone ? [['Phone', b.guestPhone] as [string, string]] : []),
  ...b.answers.map((a): [string, string] => [a.label, formatAnswer(a.value)]),
  ...(b.guestNotes ? [['Note', b.guestNotes] as [string, string]] : []),
]

/** Who booked it for the guest (D-106), as this host should read it. */
async function addedByFor(b: Booking, host: Booking) {
  if (!b.addedBy) return undefined
  if (b.addedBy === host.hostUserId) return 'You'
  const [who] = await adminDb().select({ name: profiles.fullName }).from(profiles).where(eq(profiles.id, b.addedBy)).limit(1)
  return who?.name ?? 'Someone on your team'
}

/** A host who booked it themselves only needs an email when it brings their calendar up to date. */
const newsTo = (b: Booking, host: Booking) => b.addedBy !== host.hostUserId || hostGetsFile(host)

/** Creates the booking's meeting link, puts it on the host's calendar and tells the guest, the host and the host's software. */
export async function afterConfirmed(bookingId: string, together?: 'more' | 'last') {
  try {
    await tellConfirmed(bookingId, together)
  } finally {
    // Last, so it has the meeting link.
    await tellSoftware('booking.created', bookingId)
  }
}

async function tellConfirmed(bookingId: string, together?: 'more' | 'last') {
  const first = await context(bookingId)
  if (!first || first.booking.status !== 'confirmed') return
  if (first.booking.sessionId) return afterPlaceTaken(first, together)
  const c = await setUpMeeting(first)
  const b = c.booking
  if (b.guestEmail) await sendEmail(b.guestEmail, attach(guestConfirmation(details(c, true)), guestFile(c, 'request', b.createdAt)), { replyTo: c.hostEmail, idempotencyKey: `confirm:${b.id}`, booking: b })
  await emailOthers(c, 'booked', `confirm:${b.id}`, b.createdAt)
  const tellHost = async (h: Ctx) => {
    if (h.hostEmail && newsTo(b, h.booking)) await sendEmail(h.hostEmail, attach(hostNewBooking({ ...details(h, false), guestEmail: b.guestEmail, addedBy: await addedByFor(b, h.booking), extras: guestAnswers(b), url: hostUrl(h.booking.id) }), hostFile(h, 'publish', b.createdAt)), { replyTo: b.guestEmail, idempotencyKey: `host-new:${h.booking.id}`, booking: h.booking })
  }
  await tellHost(c)
  // Their rows have the meeting link by now, so their calendars and emails do too.
  await forExtraHosts(b.id, async (other) => tellHost(await setUpMeeting(other)))
}

/** Brings a group session's calendar event up to date with who's coming, or makes its meeting if this is its first guest. */
async function refreshSession(s: Ctx): Promise<Ctx> {
  if (s.booking.hostEventId) await moveInCalendar(s)
  else await setUpMeeting(s)
  const now = (await context(s.booking.id)) ?? s
  // Someone else booked or cancelled meanwhile, so what we wrote may already be out of date.
  if (now.group?.guests.length !== s.group?.guests.length) await moveInCalendar(now)
  return now
}

/** How many guests are coming to each of these group sessions. Anything that isn't one is left out. */
export async function guestCounts(ids: (string | null)[]) {
  const known = ids.filter((id): id is string => id !== null)
  if (!known.length) return new Map<string, number>()
  const rows = await adminDb().select({ id: bookings.sessionId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(inArray(bookings.sessionId, known), eq(bookings.status, 'confirmed'))).groupBy(bookings.sessionId)
  return new Map(rows.map((r) => [r.id!, r.n]))
}

const placesTaken = (group: NonNullable<Ctx['group']>) => `${group.guests.length} of ${group.places}`

/** Someone has a place at a group event (D-102). They're told about their own booking, and the host who's coming. */
async function afterPlaceTaken(first: Ctx, together?: 'more' | 'last') {
  const before = await context(first.booking.sessionId!)
  if (!before) return
  const session = await refreshSession(before)
  // The link couldn't be made for the guests before this one, but could now.
  if (makesOwnLink(session.booking.locationType) && !before.booking.locationDetail && session.booking.locationDetail && session.group!.guests.length > 1) await emailLateLink(session, first.booking.id)
  // The place has the session's meeting link by now.
  const c = (await context(first.booking.id)) ?? first
  const b = c.booking
  if (b.guestEmail) await sendEmail(b.guestEmail, attach(guestConfirmation(details(c, true)), guestFile(c, 'request', b.createdAt)), { replyTo: c.hostEmail, idempotencyKey: `confirm:${b.id}`, booking: b })
  const tellHost = async (h: Ctx) => {
    if (together === 'more' || !h.hostEmail || !newsTo(b, h.booking)) return
    const everyone = together ? h.group!.guests.map((g) => (g.guestEmail ? `${g.guestName} <${g.guestEmail}>` : g.guestName)) : undefined
    await sendEmail(h.hostEmail, attach(hostNewBooking({ ...details(c, false), everyone, location: details(h, false).location, calendarFile: hostGetsFile(h.booking), guestEmail: b.guestEmail, addedBy: await addedByFor(b, h.booking), extras: everyone ? [] : [['Places taken', placesTaken(h.group!)], ...guestAnswers(b)], url: hostUrl(h.booking.id) }), hostFile(h, 'publish', new Date())), { replyTo: everyone ? undefined : b.guestEmail, idempotencyKey: `host-new:${b.id}:${h.booking.id}`, booking: b })
  }
  await tellHost(session)
  await forExtraHosts(session.booking.id, async (other) => tellHost(await refreshSession(other)))
}

// ── Requests (D-105) ─────────────────────────────────────────────────────────────────────────────────
// An event type can ask its host to say yes. The guest's request holds the time like a booking does, until the host
// answers or it runs out. Accepting confirms it, or asks the guest to pay first. Each step only happens to a booking
// that's still waiting for it, so whoever is first wins and nobody is told twice.

/** Not a booking yet: waiting for the host's answer, or accepted and waiting for the guest to pay. */
const undecided = or(eq(bookings.status, 'requested'), and(eq(bookings.status, 'pending_payment'), eq(bookings.needsApproval, true)))

const priceOf = (b: Booking) => (b.priceCents ? formatCents(b.priceCents) : undefined)

/** Everyone hosting a booking, the main host first. */
async function eachHost(c: Ctx, run: (host: Ctx) => Promise<void>) {
  await run(c)
  if ((c.hostNames?.length ?? 0) > 1) await forExtraHosts(c.booking.id, run)
}

/** Tells the guest their request is waiting, and each host how to answer it. */
async function afterRequested(bookingId: string) {
  const c = await context(bookingId)
  const b = c?.booking
  if (!c || !b || b.status !== 'requested' || !b.holdExpiresAt) return
  const ask = { answerBy: b.holdExpiresAt, price: priceOf(b) }
  if (b.guestEmail) await sendEmail(b.guestEmail, guestRequested(details(c, true), ask), { replyTo: c.hostEmail, idempotencyKey: `request:${b.id}`, booking: b })
  await eachHost(c, async (h) => {
    if (h.hostEmail) await sendEmail(h.hostEmail, hostRequest({ ...details(h, false), guestEmail: b.guestEmail, extras: guestAnswers(b) }, { ...ask, url: answerUrl(h.booking.id) }), { replyTo: b.guestEmail, idempotencyKey: `host-request:${h.booking.id}`, booking: h.booking })
  })
}

export type AcceptResult = { ok: true; paying: boolean } | { ok: false; reason: 'closed' | 'payments' }

/** The host says yes. It's booked now, or once the guest has paid: nobody is charged before this. */
export async function acceptRequest(bookingId: string, now = new Date()): Promise<AcceptResult> {
  const db = adminDb()
  const waiting = and(eq(bookings.id, bookingId), eq(bookings.status, 'requested'), gt(bookings.holdExpiresAt, now), isNull(bookings.mainBookingId))
  const [b] = await db.select().from(bookings).where(waiting).limit(1)
  if (!b) return { ok: false, reason: 'closed' }
  const paying = b.paymentStatus === 'pending'
  const account = paying ? await paymentAccount(b.businessId) : null
  if (paying && !account) return { ok: false, reason: 'payments' }
  const [accepted] = await db.update(bookings).set({
    approvedAt: now,
    ...(paying
      ? { status: 'pending_payment' as const, stripeAccountId: account, holdExpiresAt: new Date(Math.max(payBy(b.startsAt, now).getTime(), now.getTime() + HOLD_MINUTES * 60_000)) }
      : { status: 'confirmed' as const, holdExpiresAt: null, ...remindersFrom(b.startsAt, now) }),
  }).where(waiting).returning()
  if (!accepted) return { ok: false, reason: 'closed' }
  if (!paying) {
    await afterConfirmed(bookingId)
    return { ok: true, paying }
  }
  const c = await context(bookingId)
  const url = manageUrl(bookingId)
  if (c && b.guestEmail && url) await sendEmail(b.guestEmail, guestPayNow(details(c, true), { payBy: accepted.holdExpiresAt!, price: priceOf(b)!, refundCutoffHours: b.refundCutoffHours, url }), { replyTo: c.hostEmail, idempotencyKey: `pay:${b.id}`, booking: c.booking })
  return { ok: true, paying }
}

/**
 * Where a guest whose request was accepted pays for it, or null if there's nothing to pay any more. They can come
 * back to it, so it's always the same page: two open ones could both be paid.
 */
export async function checkoutForRequest(bookingId: string, now = new Date()): Promise<string | null> {
  const c = await context(bookingId)
  const b = c?.booking
  if (!c || !b || b.status !== 'pending_payment' || !b.needsApproval || !b.holdExpiresAt || b.holdExpiresAt <= now || !b.guestEmail || !b.priceCents || !b.stripeAccountId) return null
  const open = async (sessionId: string) => {
    const session = await stripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: b.stripeAccountId! })
    // They've paid, and we hadn't heard yet.
    if (session.payment_status === 'paid') await syncCheckout(bookingId, sessionId)
    return session.status === 'open' ? session.url : null
  }
  if (b.stripeCheckoutSessionId) return open(b.stripeCheckoutSessionId)
  const until = new Date(Math.max(b.holdExpiresAt.getTime(), now.getTime() + HOLD_MINUTES * 60_000))
  const back = manageUrl(bookingId)!
  const session = await createCheckout(
    { id: b.id, businessId: b.businessId, account: b.stripeAccountId, email: b.guestEmail, priceCents: b.priceCents, minutes: minutesOf(b), businessName: c.business.name, name: `${b.title} with ${c.hosts}` },
    { success: `${back}?session_id={CHECKOUT_SESSION_ID}`, cancel: back },
    // It closes just before we stop holding the time.
    new Date(until.getTime() - 60_000),
  )
  const db = adminDb()
  const [mine] = await db.update(bookings).set({ stripeCheckoutSessionId: session.id, holdExpiresAt: until })
    .where(and(eq(bookings.id, b.id), eq(bookings.status, 'pending_payment'), isNull(bookings.stripeCheckoutSessionId))).returning({ id: bookings.id })
  if (mine) return session.url
  // They pressed it twice, or it was called off meanwhile. Nobody has seen this page, so close it.
  await endCheckout(b.stripeAccountId, session.id)
  const [latest] = await db.select({ status: bookings.status, session: bookings.stripeCheckoutSessionId }).from(bookings).where(eq(bookings.id, b.id)).limit(1)
  return latest?.status === 'pending_payment' && latest.session ? open(latest.session) : null
}

/** Closes a payment page so it can't be paid. If someone just did, the webhook refunds them (confirmPaidCheckout). */
async function endCheckout(account: string, sessionId: string) {
  try {
    await stripe().checkout.sessions.expire(sessionId, {}, { stripeAccount: account })
  } catch (error) {
    report('Closing a payment page failed', error instanceof Error ? error.message : 'unknown error')
  }
}

/**
 * The host says no, or the guest changes their mind, before it was ever a booking. `note` is the host's message to
 * the guest, and `userId` who on the host's side did it. Returns whether it was still open.
 */
export async function closeRequest(bookingId: string, by: 'guest' | 'business', note?: string, userId?: string): Promise<boolean> {
  const [b] = await adminDb().update(bookings).set({ status: 'cancelled', cancelledAt: sql`now()`, cancelledBy: by, cancellationNote: note || null })
    .where(and(eq(bookings.id, bookingId), undecided, isNull(bookings.mainBookingId))).returning()
  if (!b) return false
  if (b.stripeCheckoutSessionId && b.stripeAccountId) await endCheckout(b.stripeAccountId, b.stripeCheckoutSessionId)
  const c = await context(b.id)
  if (!c) return true
  if (by === 'business' && b.guestEmail) {
    const call = details(c, true)
    // Once accepted, it's a cancellation to them, not a no.
    const message = b.approvedAt ? guestCancelled(call, by, 'not_paid', b.cancellationNote) : guestRequestClosed(call, 'declined', { note: b.cancellationNote, priced: b.priceCents !== null, bookUrl: bookAgainUrl(c) })
    await sendEmail(b.guestEmail, message, { replyTo: c.hostEmail, idempotencyKey: `cancel:${b.id}`, booking: c.booking })
  }
  await eachHost(c, async (h) => {
    if (h.hostEmail && userId !== h.booking.hostUserId) await sendEmail(h.hostEmail, hostRequestClosed({ ...details(h, false), guestEmail: b.guestEmail }, by === 'guest' ? 'withdrawn' : 'declined'), { replyTo: b.guestEmail, idempotencyKey: `host-cancel:${h.booking.id}`, booking: h.booking })
  })
  return true
}

/** A one-off only opens again once what was booked with it is cancelled (D-167). */
const bookAgainUrl = (c: Ctx) => (c.booking.clientLinkId && !(c.oneOff && c.booking.status === 'confirmed') && clientLinkUrl(c.booking.clientLinkId)) || `${siteUrl}${bookingPath(c.business.slug)}`

/** The request a host's emailed link is about, and which host has it. Null if it isn't theirs to answer any more. */
export async function requestFromLink(token: string) {
  const key = answerKey()
  const rowId = key && verifyManageToken(token, key)
  if (!rowId) return null
  const [row] = await adminDb().select({ id: bookings.id, main: bookings.mainBookingId, userId: bookings.hostUserId }).from(bookings)
    .innerJoin(memberships, eq(memberships.id, bookings.hostMembershipId))
    .where(and(eq(bookings.id, rowId), eq(memberships.status, 'active'))).limit(1)
  const c = row && (await context(row.main ?? row.id))
  return c?.booking.needsApproval ? { booking: c.booking as Booking, business: c.business, hostName: c.hosts, userId: row.userId } : null
}

/**
 * Tells people about requests that ran out: the host never answered, or the guest never paid. Marking them expired
 * is separate (expireOldHolds), and may have happened when someone else took the time. Each is claimed before its
 * email, and let go again if that couldn't be sent, like reminders are.
 */
export async function tellLapsedRequests(now = new Date()) {
  if (!isEmailConfigured) return 0
  const db = adminDb()
  const untold = and(eq(bookings.status, 'expired'), eq(bookings.needsApproval, true), isNull(bookings.lapseToldAt), isNull(bookings.mainBookingId))
  const waiting = await db.select({ id: bookings.id }).from(bookings).where(untold).orderBy(bookings.holdExpiresAt, bookings.id).limit(50)
  let told = 0
  for (const { id } of waiting) {
    const [b] = await db.update(bookings).set({ lapseToldAt: now }).where(and(eq(bookings.id, id), untold)).returning()
    if (!b) continue
    const why = b.approvedAt ? 'unpaid' as const : 'unanswered' as const
    let failed = false
    try {
      const c = await context(id)
      if (c && b.guestEmail) failed = (await deliverEmail(b.guestEmail, guestRequestClosed(details(c, true), why, { priced: b.priceCents !== null, bookUrl: bookAgainUrl(c) }), { replyTo: c.hostEmail, idempotencyKey: `lapsed:${id}` })) === 'failed'
      if (c && !failed) await eachHost(c, async (h) => {
        if (h.hostEmail) await sendEmail(h.hostEmail, hostRequestClosed({ ...details(h, false), guestEmail: b.guestEmail }, why), { replyTo: b.guestEmail, idempotencyKey: `host-lapsed:${h.booking.id}`, booking: h.booking })
      })
    } catch (error) {
      report('Telling a guest their request ran out failed', error)
      failed = true
    }
    if (failed) await db.update(bookings).set({ lapseToldAt: null }).where(and(eq(bookings.id, id), eq(bookings.lapseToldAt, now)))
    else told++
  }
  return told
}

// ── Changes ──────────────────────────────────────────────────────────────────────────────────────────

async function refund(bookingId: string, paymentIntentId: string, account: string): Promise<boolean> {
  try {
    await stripe().refunds.create({ payment_intent: paymentIntentId, metadata: { booking_id: bookingId } }, { stripeAccount: account, idempotencyKey: `refund:${bookingId}` })
    await adminDb().update(bookings).set({ paymentStatus: 'refunded' }).where(eq(bookings.id, bookingId))
    return true
  } catch (error) {
    report('Refund failed', error)
    await adminDb().update(bookings).set({ paymentStatus: 'refund_failed' }).where(eq(bookings.id, bookingId))
    return false
  }
}

export type CancelResult = { ok: true; refund: 'full' | 'none' | 'not_paid'; refundFailed: boolean } | { ok: false }

/**
 * Cancels a confirmed call, refunds per the policy (D-056), removes the calendar event and emails people.
 * `note` is the host's message to the guest (D-082). `userId` is who on the business's side cancelled it.
 */
export async function cancelBooking(bookingId: string, by: 'guest' | 'business', now = new Date(), note?: string, userId?: string): Promise<CancelResult> {
  const cancelled = { status: 'cancelled' as const, cancelledAt: sql`now()`, cancelledBy: by, cancellationNote: note || null }
  const [found] = await adminDb().select({ places: bookings.places, status: bookings.status }).from(bookings).where(eq(bookings.id, bookingId)).limit(1)
  if (found?.places) return by === 'business' ? cancelSession(bookingId, cancelled, now, userId) : { ok: false }
  // Not a booking yet (D-105). Someone may accept or pay for it at the same moment, and then it is one.
  if ((found?.status === 'requested' || found?.status === 'pending_payment') && (await closeRequest(bookingId, by, note, userId))) return { ok: true, refund: 'not_paid', refundFailed: false }
  const [b] = await adminDb()
    .update(bookings)
    .set(cancelled)
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'confirmed'), isNull(bookings.coachingClientId), isNull(bookings.mainBookingId)))
    .returning()
  if (!b) return { ok: false }

  const decision = refundOnCancel({ paid: b.paymentStatus === 'paid', cancelledBy: by, startsAt: b.startsAt, cutoffHours: b.refundCutoffHours, now })
  let refundFailed = false
  if (decision === 'full' && b.stripePaymentIntentId && b.stripeAccountId) refundFailed = !(await refund(b.id, b.stripePaymentIntentId, b.stripeAccountId))
  await afterBookingCancelled(b, decision, userId)
  return { ok: true, refund: decision, refundFailed }
}

/**
 * A guest's place is always locked before the session it's in, here and by the database when a place changes, so
 * two changes to one session wait for each other instead of getting stuck.
 */
const lockPlaces = (tx: Exec, sessionId: string) => tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.sessionId, sessionId)).orderBy(bookings.id).for('update')

/** The host calls off a whole group session (D-102): everyone is told, and anyone who paid is refunded. */
async function cancelSession(id: string, cancelled: Pick<typeof bookings.$inferInsert, 'status' | 'cancelledBy' | 'cancellationNote'> & { cancelledAt: ReturnType<typeof sql> }, now: Date, userId?: string): Promise<CancelResult> {
  const guests = await adminDb().transaction(async (tx) => {
    await lockPlaces(tx, id)
    // Then the session: nobody can take a place after this, and its host's time is free.
    const [session] = await tx.update(bookings).set(cancelled).where(and(eq(bookings.id, id), eq(bookings.status, 'confirmed'))).returning({ id: bookings.id })
    if (!session) return null
    await tx.update(bookings).set({ status: 'expired' }).where(and(eq(bookings.sessionId, id), eq(bookings.status, 'pending_payment')))
    return tx.update(bookings).set(cancelled).where(and(eq(bookings.sessionId, id), eq(bookings.status, 'confirmed'))).returning()
  })
  if (!guests) return { ok: false }
  let refunded = 0
  let refundFailed = false
  await inBatches(guests, async (g) => {
    const decision = refundOnCancel({ paid: g.paymentStatus === 'paid', cancelledBy: 'business', startsAt: g.startsAt, cutoffHours: g.refundCutoffHours, now })
    if (decision === 'full' && g.stripePaymentIntentId && g.stripeAccountId) {
      refunded++
      if (!(await refund(g.id, g.stripePaymentIntentId, g.stripeAccountId))) refundFailed = true
    }
    const c = await context(g.id)
    if (c && g.guestEmail) await sendEmail(g.guestEmail, attach(guestCancelled(details(c, true), 'business', decision, g.cancellationNote), guestFile(c, 'cancel', g.cancelledAt ?? new Date())), { replyTo: c.hostEmail, idempotencyKey: `cancel:${g.id}`, booking: c.booking })
    await tellSoftware('booking.cancelled', g.id)
  })
  const s = await context(id)
  if (s) {
    // As for other bookings: everyone hosting it but the person who cancelled.
    const tell = (s.hostNames?.length ?? 0) > 1 || Boolean(userId)
    const finish = async (h: Ctx) => {
      await removeFromCalendar(h.booking)
      if (tell && userId !== h.booking.hostUserId && h.hostEmail) await sendEmail(h.hostEmail, attach(hostGuestChange({ ...details(h, false), guestEmail: null, cancelledByTeam: true }, 'cancelled', refunded ? 'full' : 'not_paid'), hostFile(h, 'cancel', new Date())), { idempotencyKey: `host-cancel:${h.booking.id}`, booking: h.booking })
    }
    await removeZoomMeeting(s.booking)
    await finish(s)
    await forExtraHosts(id, finish)
  }
  return { ok: true, refund: refunded ? 'full' : 'not_paid', refundFailed }
}

/** One guest's place is cancelled, by them or the host. The session goes on without them, unless they were the last. */
async function afterPlaceCancelled(b: Booking, decision: 'full' | 'none' | 'not_paid', userId?: string) {
  const by = b.cancelledBy ?? 'business'
  const at = b.cancelledAt ?? new Date()
  const c = await context(b.id)
  if (c && b.guestEmail) await sendEmail(b.guestEmail, attach(guestCancelled(details(c, true), by, decision, b.cancellationNote), guestFile(c, 'cancel', at)), { replyTo: c.hostEmail, idempotencyKey: `cancel:${b.id}`, booking: c.booking })
  const s = await context(b.sessionId!)
  if (!c || !s) return
  const on = s.booking.status === 'confirmed' || s.booking.status === 'pending_payment'
  const finish = async (h: Ctx) => {
    if (on) await moveInCalendar(h)
    else await removeFromCalendar(h.booking)
    if (by === 'guest' || userId !== h.booking.hostUserId) {
      if (h.hostEmail) await sendEmail(h.hostEmail, attach(hostGuestChange({ ...details(c, false), guestEmail: b.guestEmail, cancelledByTeam: by === 'business', placesTaken: on ? placesTaken(h.group!) : 'none' }, 'cancelled', decision), hostFile(h, on ? 'publish' : 'cancel', new Date())), { replyTo: b.guestEmail, idempotencyKey: `host-cancel:${b.id}:${h.booking.id}`, booking: c.booking })
    }
  }
  if (!on) await removeZoomMeeting(s.booking)
  await finish(s)
  await forExtraHosts(s.booking.id, finish)
}

export async function afterBookingCancelled(b: Booking, decision: 'full' | 'none' | 'not_paid' = 'not_paid', userId?: string) {
  try {
    await tellCancelled(b, decision, userId)
  } finally {
    await tellSoftware('booking.cancelled', b.id)
  }
}

async function tellCancelled(b: Booking, decision: 'full' | 'none' | 'not_paid', userId?: string) {
  if (b.sessionId) return afterPlaceCancelled(b, decision, userId)
  const by = b.cancelledBy ?? 'business'
  await removeFromCalendar(b)
  await removeZoomMeeting(b)
  const c = await context(b.id)
  if (c) {
    if (b.guestEmail) {
      await sendEmail(b.guestEmail, attach(guestCancelled(details(c, true), by, decision, b.cancellationNote), guestFile(c, 'cancel', b.cancelledAt ?? new Date())), { replyTo: c.hostEmail, idempotencyKey: `cancel:${b.id}`, booking: c.booking })
    }
    await emailOthers(c, 'cancelled', `cancel:${b.id}`, b.cancelledAt ?? new Date())
    const tellHost = async (h: Ctx) => {
      if (h.hostEmail) await sendEmail(h.hostEmail, attach(hostGuestChange({ ...details(h, false), guestEmail: b.guestEmail, cancelledByTeam: by === 'business' }, 'cancelled', decision), hostFile(h, 'cancel', b.cancelledAt ?? new Date())), { replyTo: b.guestEmail, idempotencyKey: `host-cancel:${h.booking.id}`, booking: h.booking })
    }
    // Several people hosting together also hear about it when one of them cancels (D-095), and so does a host whose
    // owner or administrator did (D-109).
    const together = (c.hostNames?.length ?? 0) > 1
    if (by === 'guest' || ((together || userId) && userId !== b.hostUserId)) await tellHost(c)
    if (together) await forExtraHosts(b.id, async (other) => {
      await removeFromCalendar(other.booking)
      if (by === 'guest' || userId !== other.booking.hostUserId) await tellHost(other)
    })
  }
}

const minutesOf = (b: Pick<Booking, 'startsAt' | 'endsAt'>) => Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000)

/** A page's rules for moving a booking made on it, which keeps the length it was booked for. */
export const pageForMoving = (page: BookingPage, b: Pick<Booking, 'startsAt' | 'endsAt'>): BookingPage => ({ ...page, durationMinutes: minutesOf(b) })

/** Whoever else is free, when a booking changes hosts (D-151). */
export const ANYONE_ELSE = 'anyone'

/**
 * Who could host a booking instead (D-151): anyone at the business who takes bookings, by name. `inTurn` are the ones who
 * share its event type, or everyone when nobody does. Nobody when several people host it, because they all have to be there.
 */
export async function otherHosts(b: Pick<Booking, 'id' | 'businessId' | 'bookingPageId' | 'hostMembershipId'>): Promise<(Person & { inTurn: boolean })[]> {
  if ((await extraHosts(b.id)).length) return []
  const db = adminDb()
  const [people, [page]] = await Promise.all([
    db.select({ id: memberships.id, name: profiles.fullName }).from(memberships).innerJoin(profiles, eq(profiles.id, memberships.userId))
      .where(and(eq(memberships.businessId, b.businessId), eq(memberships.status, 'active'), eq(memberships.coaches, true), ne(memberships.id, b.hostMembershipId))).orderBy(profiles.fullName, memberships.id),
    b.bookingPageId ? db.select().from(bookingPages).where(eq(bookingPages.id, b.bookingPageId)).limit(1) : [],
  ])
  const sharing = page && !page.hostMembershipId && !page.needsEveryone ? (await hostsOf(page)).map((h) => h.id) : []
  const some = people.some((p) => sharing.includes(p.id))
  return people.map((p) => ({ id: p.id, name: p.name ?? 'Someone on your team', inTurn: !some || sharing.includes(p.id) }))
}

type Moving = Pick<Booking, 'id' | 'businessId' | 'startsAt' | 'endsAt' | 'bookingPageId' | 'hostMembershipId'>

/** When each of the people who'd host a moved booking can start: whoever has it now together, or each of the ones `to` asks for. */
async function timesPerHost(b: Moving, now: Date, only?: Date, to?: string) {
  const [page] = b.bookingPageId ? await adminDb().select().from(bookingPages).where(eq(bookingPages.id, b.bookingPageId)).limit(1) : []
  const sharing = page ? await hostsOf(page) : []
  const last = new Date(now.getTime() + MAX_LOOKAHEAD_DAYS * DAY_MS)
  const rules = { durationMinutes: minutesOf(b), bufferBeforeMinutes: page?.bufferBeforeMinutes ?? 0, bufferAfterMinutes: page?.bufferAfterMinutes ?? 0, minNoticeMinutes: 0 }
  const teams = !to || to === b.hostMembershipId ? [await bookingHosts(b)] : (await otherHosts(b)).filter((p) => (to === ANYONE_ELSE ? p.inTurn : p.id === to)).map((p) => [p.id])
  const times = only && (only <= now || only > last) ? [] : await Promise.all(teams.map(async (hosts) => {
    // It's in the way of nobody but whoever has it.
    const theirs = hosts[0] === b.hostMembershipId
    const result = await hostStarts(rules, hosts, only ?? now, only ?? last, now, { ignoreBookingId: theirs ? b.id : undefined, recent: !only, hours: hoursOf(page, sharing), orExact: page && parseOpenTimes(page.openTimes) })
    return { hosts, ...result, starts: result.starts.filter((s) => s > now && !(theirs && s.getTime() === b.startsAt.getTime())) }
  }))
  return { page, sharing, times }
}

/**
 * Times a host can move a booking to (D-088): when they're free in the event type's hours, with its
 * buffers. Its notice and booking window are for guests, so they don't apply. `to` is who should host it from now
 * on (D-151): someone's membership, or ANYONE_ELSE. Then the time it has now counts too, if they're free.
 */
export async function timesToMoveTo(b: Moving, now = new Date(), only?: Date, to?: string): Promise<SlotsResult> {
  const { times } = await timesPerHost(b, now, only, to)
  const starts = [...new Set(times.flatMap((t) => t.starts.map(Number)))].sort((x, y) => x - y).map((t) => new Date(t))
  return { starts, calendarUnavailable: starts.length === 0 && times.some((t) => t.calendarUnavailable) }
}

/** Someone on the host's side is making a change: who they are, and their message to the guest. */
export interface HostMove {
  userId: string
  note?: string
  /** Who should host it from now on, if not whoever does (see timesToMoveTo). */
  to?: string
}

export type MoveResult = { ok: true } | { ok: false; reason: 'taken' | 'calendar' | 'closed' }

/**
 * Moves a confirmed call to a new open time (no new charge), and updates the calendar and people. Guests
 * follow the page's rules; `host` is for the host's side (D-088).
 */
export async function rescheduleBooking(bookingId: string, newStart: Date, now = new Date(), host?: HostMove): Promise<MoveResult> {
  const db = adminDb()
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1)
  if (!b || b.coachingClientId || b.mainBookingId || b.sessionId || !b.guestEmail || b.status !== 'confirmed' || !guestCanChange(b.startsAt, now)) return { ok: false, reason: 'closed' }
  if (host?.to && host.to !== b.hostMembershipId) return moveToNewHost(b, newStart, now, host)

  const hosts = await bookingHosts(b)
  let check: SlotsResult
  // Their host said yes to one time, not to any (D-105).
  if (!host && b.needsApproval) return { ok: false, reason: 'closed' }
  // The host may go over their own limits; guests can't move to a day, week or month that's full (D-090, D-160).
  let limit: StartOptions['limit']
  if (host) check = await timesToMoveTo(b, now, newStart)
  else {
    const [page] = b.bookingPageId ? await db.select().from(bookingPages).where(eq(bookingPages.id, b.bookingPageId)).limit(1) : []
    if (!page) return { ok: false, reason: 'closed' }
    limit = page
    const window = bookingWindow(page, now)
    if (newStart < window.from || newStart > window.to) return { ok: false, reason: 'taken' }
    // The call stays with its coach, also on a shared page (D-061).
    check = await availableStarts(pageForMoving(page, b), newStart, newStart, now, { ignoreBookingId: b.id, hosts })
  }
  if (check.calendarUnavailable) return { ok: false, reason: 'calendar' }
  if (!check.starts.some((s) => s.getTime() === newStart.getTime())) return { ok: false, reason: 'taken' }

  const newEnd = new Date(newStart.getTime() + (b.endsAt.getTime() - b.startsAt.getTime()))
  let moved: Booking
  try {
    const at = await Promise.all(hosts.map(async (membershipId) => ({ membershipId, ...(await hostContext(membershipId))! })))
    const result = await withinLimits(limit, at, newStart, now, (tx) => tx
      .update(bookings)
      // The guest didn't choose this time, so they can always cancel it for a full refund.
      .set({ startsAt: newStart, endsAt: newEnd, moves: sql`${bookings.moves} + 1`, ...remindersFrom(newStart, now), ...(host ? { refundCutoffHours: 0 } : {}) })
      // If someone else moved it a moment ago, this person was looking at the old time.
      .where(and(eq(bookings.id, b.id), eq(bookings.status, 'confirmed'), eq(bookings.startsAt, b.startsAt)))
      .returning(), b.id)
    if (result === 'full') return { ok: false, reason: 'taken' }
    if (!result[0]) return { ok: false, reason: 'closed' }
    moved = result[0]
  } catch (error) {
    if (isOverlap(error)) return { ok: false, reason: 'taken' }
    throw error
  }

  await afterBookingMoved(moved, host)
  return { ok: true }
}

/** Apply the committed time to the existing provider records and notify the original invitees, and the host's software. */
export async function afterBookingMoved(moved: Booking, host?: HostMove) {
  try {
    await tellMoved(moved, host)
  } finally {
    await tellSoftware('booking.moved', moved.id)
  }
}

async function tellMoved(moved: Booking, host?: HostMove) {
  let c = await context(moved.id)
  if (!c || c.booking.status !== 'confirmed' || c.booking.startsAt.getTime() !== moved.startsAt.getTime()) return
  // Zoom first, so a new link is in the calendar event and emails too. One that couldn't be made gets another chance.
  if (c.booking.locationType === 'zoom' && (c.booking.zoomMeetingId || c.booking.zoomRetryAt)) {
    if (c.booking.zoomMeetingId) await moveZoomMeeting(c)
    else await addZoomMeeting(c)
    c = (await context(moved.id)) ?? c
  }
  // Booked before the host connected a calendar, or it couldn't be added: this is another chance.
  const addNow = !c.booking.hostEventId && (c.booking.locationType === 'google_meet' || c.booking.calendarRetryAt !== null)
  if (addNow) await addToCalendar(c)
  if (addNow || !c.booking.guestInvite) {
    await settleGuestInvite(moved.id)
    c = (await context(moved.id)) ?? c
  }
  const b = c.booking
  if (!addNow) await moveInCalendar(c)
  const at = new Date()
  const stamp = at.getTime()
  if (b.guestEmail) await sendEmail(b.guestEmail, attach(guestRescheduled(details(c, true), host && { note: host.note, paid: b.paymentStatus === 'paid' }), guestFile(c, 'request', at)), { replyTo: c.hostEmail, idempotencyKey: `moved:${b.id}:${stamp}`, booking: b })
  await emailOthers(c, 'moved', `moved:${b.id}:${stamp}`, at)
  // A host who moved it themselves only needs an email when it brings their calendar up to date.
  const tellHost = async (h: Ctx) => {
    if (h.hostEmail && (host?.userId !== h.booking.hostUserId || hostGetsFile(h.booking))) await sendEmail(h.hostEmail, attach(hostGuestChange({ ...details(h, false), guestEmail: b.guestEmail, staffMoved: Boolean(host) }, 'rescheduled'), hostFile(h, 'publish', at)), { replyTo: b.guestEmail, idempotencyKey: `host-moved:${h.booking.id}:${stamp}`, booking: h.booking })
  }
  await tellHost(c)
  await forExtraHosts(b.id, async (other) => {
    if (other.booking.hostEventId) await moveInCalendar(other)
    else await addToCalendar(other)
    await tellHost((await context(other.booking.id)) ?? other)
  })
}

/** What changes when someone else becomes a booking's host. */
const underNewHost = (b: Booking, membershipId: string, userId: string, { locationType, locationDetail }: Place = b) => ({
  hostMembershipId: membershipId,
  hostUserId: userId,
  locationType,
  locationDetail: makesOwnLink(locationType) ? null : locationDetail,
  zoomMeetingId: null,
  ...ZOOM_SETTLED,
  calendarAccountId: null,
  hostCalendarId: null,
  hostEventId: null,
  ...CALENDAR_SETTLED,
  // The new host's calendar invites them if it can. Someone with a file keeps getting files.
  guestInvite: b.guestInvite === 'google' ? null : b.guestInvite,
  // They didn't choose this host, so they can always cancel for a full refund.
  refundCutoffHours: 0,
})

/**
 * Where a booking is once `to` hosts it (D-150): their own place if they have one there. Otherwise it stays where it is,
 * unless that was only the old host's place (`theirs`): then it's where the event type says.
 */
function placeWith(b: Booking, page: BookingPage | undefined, to: PageHost | undefined, theirs: boolean): Place {
  const usual = page && placeOf(page)
  const wanted = page && to?.locationType ? placeOf(page, to) : theirs && usual ? usual : b
  // Nobody has asked this guest for a number to call.
  const works = (p: Place | undefined): p is Place => Boolean(p) && (p!.locationType !== 'phone' || b.guestPhone !== null)
  return [wanted, usual, b].find(works) ?? wanted
}

/**
 * Gives a booking to the first of `candidates` who's free at that time, in the hours it can be booked (D-094). It keeps its
 * time, price and answers, but gets a new meeting link and calendar event. `theirs` when it was at the old host's own
 * place. Returns who took it, if anyone could.
 */
async function handOver(b: Booking, candidates: string[], now: Date, theirs: boolean): Promise<string | null> {
  const db = adminDb()
  const before = await context(b.id)
  if (!before) return null
  const [page] = b.bookingPageId ? await db.select().from(bookingPages).where(eq(bookingPages.id, b.bookingPageId)).limit(1) : []
  const sharing = page ? await hostsOf(page) : []
  for (const membershipId of candidates) {
    const free = await freeTimes(membershipId, b.startsAt, b.endsAt, now, hoursOf(page, sharing)(membershipId), page && parseOpenTimes(page.openTimes))
    if (!Array.isArray(free) || !free.some((f) => f.start <= b.startsAt && f.end >= b.endsAt)) continue
    const host = await hostContext(membershipId)
    if (!host) continue
    const place = placeWith(b, page, sharing.find((h) => h.id === membershipId), theirs)
    let taken: Booking | undefined
    try {
      [taken] = await db.transaction(async (tx) => {
        await lockPlaces(tx, b.id)
        return tx.update(bookings).set(underNewHost(b, membershipId, host.userId, place)).where(and(eq(bookings.id, b.id), eq(bookings.status, 'confirmed'), eq(bookings.hostMembershipId, b.hostMembershipId))).returning()
      })
    } catch (error) {
      if (isOverlap(error)) continue
      throw error
    }
    // Cancelled by the guest a moment ago.
    if (!taken) return null
    // It has its new host now, so nothing after this may stop the next booking from finding one.
    await afterHandedOver(before).catch((error) => report(`Finishing the handover of booking ${b.id} failed`, error))
    return membershipId
  }
  return null
}

/**
 * Moves a booking to someone else (D-151), at a new time or the one it has. With several to choose from, it's offered to
 * them in the same order as a new booking would be.
 */
async function moveToNewHost(b: Booking, newStart: Date, now: Date, host: HostMove): Promise<MoveResult> {
  const before = await context(b.id)
  const { page, sharing, times } = await timesPerHost(b, now, newStart, host.to)
  if (!before) return { ok: false, reason: 'closed' }
  const free = times.filter((t) => t.starts.some((s) => s.getTime() === newStart.getTime())).map((t) => t.hosts)
  if (!free.length) return { ok: false, reason: times.some((t) => t.calendarUnavailable) ? 'calendar' : 'taken' }
  const ids = free.flat()
  const order = page && ids.every((id) => sharing.some((h) => h.id === id))
    ? bestFirst(free, page, sharing, await pageLoad(page.id, ids, now)).flat()
    : fairestFirst(ids, await upcomingByMember(b.businessId, now))
  const theirs = Boolean(sharing.find((h) => h.id === b.hostMembershipId)?.locationType)
  const sameTime = newStart.getTime() === b.startsAt.getTime()
  for (const membershipId of order) {
    const taker = await hostContext(membershipId)
    if (!taker) continue
    // A time someone never paid for is free again.
    await adminDb().update(bookings).set({ status: 'expired' }).where(and(eq(bookings.hostUserId, taker.userId), lapsed(now)))
    try {
      const [moved] = await adminDb().update(bookings).set({
        ...underNewHost(b, membershipId, taker.userId, placeWith(b, page, sharing.find((h) => h.id === membershipId), theirs)),
        ...(sameTime ? {} : { startsAt: newStart, endsAt: new Date(newStart.getTime() + minutesOf(b) * 60_000), moves: sql`${bookings.moves} + 1`, ...remindersFrom(newStart, now) }),
        // If someone else changed it a moment ago, this person was looking at the old booking.
      }).where(and(eq(bookings.id, b.id), eq(bookings.status, 'confirmed'), eq(bookings.startsAt, b.startsAt), eq(bookings.hostMembershipId, b.hostMembershipId))).returning({ id: bookings.id })
      if (!moved) return { ok: false, reason: 'closed' }
    } catch (error) {
      if (isOverlap(error)) continue
      throw error
    }
    // It's saved, so what's left can't be allowed to look like it wasn't.
    await afterHandedOver(before, host).catch((error) => report(`Finishing the change of host for booking ${b.id} failed`, error))
    return { ok: true }
  }
  return { ok: false, reason: 'taken' }
}

/** Clears up after a host whose place in a booking someone else has taken: their calendar event and Zoom meeting. */
async function clearOldMeeting(old: Booking) {
  // One we never heard back about may still be there (D-092).
  if (old.hostEventId || old.calendarRetryAt) {
    try {
      const spot = spotOf(await accountsOf(old.hostUserId), old)
      if (spot) await deleteEvent(spot, old.hostEventId, old.id, true)
    } catch (error) {
      report('Removing the handed-over booking from the old host’s calendar failed', error)
    }
  }
  if (old.zoomMeetingId) {
    try {
      await deleteZoomMeeting(old.hostUserId, old.zoomMeetingId)
    } catch (error) {
      report('Deleting the old host’s Zoom meeting failed', error)
    }
  }
}

/**
 * Moves the meeting and calendar event to the new host, and tells them and the guest. `before` is how it was. `by` is
 * who chose the new host (D-151); without it, the old one has left.
 */
async function afterHandedOver(before: Ctx, by?: HostMove) {
  try {
    await tellHandedOver(before, by)
  } finally {
    await tellNewHosts(before.booking.id)
  }
}

/** Tells the host's software about a booking whose hosts have changed: each guest's, for a group event. */
async function tellNewHosts(bookingId: string) {
  const c = await context(bookingId)
  if (c) await eachGuest(c, async (g) => tellSoftware('booking.moved', g.booking.id))
}

async function tellHandedOver(before: Ctx, by?: HostMove) {
  const old = before.booking
  await clearOldMeeting(old)
  const now = await context(old.id)
  if (!now) return
  const c = await setUpMeeting(now)
  const b = c.booking
  const host = before.hostName ?? 'Your host'
  const at = new Date()
  // It can go to someone, and back, and to them again.
  const key = `${b.hostMembershipId}${by ? `:${at.getTime()}` : ''}`
  const change = by && { moved: b.startsAt.getTime() !== old.startsAt.getTime(), note: by.note }
  // A new link comes with every new host. Somewhere else to go, or being called instead, is worth saying.
  const elsewhere = b.locationType !== old.locationType || (!makesOwnLink(b.locationType) && b.locationType !== 'phone' && b.locationDetail !== old.locationDetail)
  await eachGuest(c, async (g, email) => {
    await sendEmail(email, attach(guestNewHost(details(g, true), { host, elsewhere, paid: g.booking.paymentStatus === 'paid', googleInvited: old.guestInvite === 'google', change }), guestFile(g, 'request', at)), { replyTo: c.hostEmail, idempotencyKey: `new-host:${g.booking.id}:${key}`, booking: g.booking })
    await emailOthers(g, change?.moved ? 'moved' : 'host', `new-host:${g.booking.id}:${key}`, at)
  })
  // Whoever made the change only needs an email when it brings their calendar up to date.
  if (c.hostEmail && (by?.userId !== b.hostUserId || hostGetsFile(b))) await sendEmail(c.hostEmail, attach(hostHandedOver({ ...details(c, false), guestEmail: b.guestEmail, extras: isWholeGroup(c) ? [['Coming', c.group!.guests.map(contact).join(', ')]] : guestAnswers(b) }, { host, checkLocation: !makesOwnLink(b.locationType) && b.locationType !== 'phone' && b.locationDetail === old.locationDetail, change }), hostFile(c, 'publish', at)), { replyTo: b.guestEmail, idempotencyKey: `handed-over:${b.id}:${key}`, booking: b })
  if (by && before.hostEmail && (by.userId !== old.hostUserId || hostGetsFile(old))) await sendEmail(before.hostEmail, attach(hostGaveAway({ ...details(before, false), guestEmail: b.guestEmail }, { to: c.hostName ?? 'Someone else' }), hostFile(before, 'cancel', at)), { replyTo: c.hostEmail, idempotencyKey: `gave-away:${b.id}:${key}`, booking: b })
}

/**
 * One of several people hosting a booking has left (D-095): it goes ahead with the others. `b` is the leaving
 * host's row. If that's the main one, another host's takes its place, because the guest's link, payment and
 * emails belong to it. Returns whether it was still on.
 */
async function leaveTogether(b: Booking): Promise<boolean> {
  const db = adminDb()
  const mainId = b.mainBookingId ?? b.id
  const before = await context(b.id)
  if (!before) return false
  let replaced: Booking | undefined
  if (b.mainBookingId) {
    const [gone] = await db.delete(bookings).where(and(eq(bookings.id, b.id), eq(bookings.status, 'confirmed'))).returning({ id: bookings.id })
    if (!gone) return false
    await db.transaction(async (tx) => {
      await lockPlaces(tx, mainId)
      await tx.update(bookings).set({ refundCutoffHours: 0 }).where(eq(bookings.id, mainId))
    })
  } else {
    const others = await extraHosts(b.id)
    const next = others[await leadHost(others.map((o) => ({ userId: o.hostUserId })), b.locationType)]
    const moved = await db.transaction(async (tx) => {
      await lockPlaces(tx, b.id)
      const [current] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, b.id)).for('update')
      if (current?.status !== 'confirmed') return false
      await tx.delete(bookings).where(eq(bookings.id, next.id))
      await tx.update(bookings).set(underNewHost(b, next.hostMembershipId, next.hostUserId)).where(eq(bookings.id, b.id))
      return true
    })
    if (!moved) return false
    replaced = next
  }
  try {
    await clearOldMeeting(b)
    if (replaced) await clearOldMeeting(replaced)
    const now = await context(mainId)
    if (!now) return true
    const c = replaced ? await setUpMeeting(now) : now
    const host = before.hostName ?? 'One of your hosts'
    const at = new Date()
    await eachGuest(c, async (g, email) => {
      await sendEmail(email, attach(guestNewHost(details(g, true), { host, paid: g.booking.paymentStatus === 'paid', googleInvited: Boolean(replaced) && b.guestInvite === 'google', together: true }), guestFile(g, 'request', at)), { replyTo: c.hostEmail, idempotencyKey: `hosts:${g.booking.id}:${b.hostMembershipId}`, booking: g.booking })
      await emailOthers(g, 'host', `hosts:${g.booking.id}:${b.hostMembershipId}`, at)
    })
    const tellHost = async (h: Ctx) => {
      if (h.hostEmail) await sendEmail(h.hostEmail, attach(hostLeftBooking(details(h, false), { host }), hostFile(h, 'publish', at)), { replyTo: c.booking.guestEmail, idempotencyKey: `host-left:${h.booking.id}:${b.hostMembershipId}`, booking: h.booking })
    }
    await tellHost(c)
    await forExtraHosts(mainId, async (other) => {
      // The meeting may have a new link.
      await moveInCalendar(other)
      await tellHost(other)
    })
    await tellNewHosts(mainId)
  } catch (error) {
    report(`Finishing the change of hosts for booking ${mainId} failed`, error)
  }
  return true
}

/** Whether a booking has other hosts (D-095). */
const hasOtherHosts = sql`exists (select 1 from public.bookings other where other.main_booking_id = ${bookings.id})`

/** Upcoming bookings each member hosts by themselves for this business, not counting old coaching sessions (D-136). */
export async function upcomingByMember(businessId: string, now = new Date()) {
  const rows = await adminDb().select({ host: bookings.hostMembershipId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(eq(bookings.businessId, businessId), eq(bookings.status, 'confirmed'), gt(bookings.startsAt, now), isNull(bookings.coachingClientId), isNull(bookings.mainBookingId), isNull(bookings.sessionId), not(hasOtherHosts)))
    .groupBy(bookings.hostMembershipId)
  return new Map(rows.map((r) => [r.host, r.n]))
}

/**
 * Someone was removed from a business or left it (D-058): release any payment holds, stop their booking
 * pages there, and deal with their upcoming bookings. Each goes to one of `takers` who's free, if any were
 * given (D-094): first the others from its own group, then whoever has the fewest coming up. The rest are
 * business cancellations, and paid guests are refunded in full. Meetings they host with others go ahead
 * without them (D-095). Their other businesses are untouched.
 */
export async function releaseMember(membershipId: string, now = new Date(), takers: string[] = []) {
  const db = adminDb()
  await db.update(bookingPages).set({ active: false, updatedAt: sql`now()` }).where(eq(bookingPages.hostMembershipId, membershipId))
  // Bookings at a place of their own (D-150) go back to the event type's.
  const ownPlace = new Set((await db.select({ id: bookingPageHosts.bookingPageId }).from(bookingPageHosts).where(and(eq(bookingPageHosts.membershipId, membershipId), isNotNull(bookingPageHosts.locationType)))).map((p) => p.id))
  // Shared pages carry on with the other coaches (D-061).
  await db.delete(bookingPageHosts).where(eq(bookingPageHosts.membershipId, membershipId))
  // Requests are off too, whether nobody has answered or the guest hasn't paid yet: they asked for this person (D-105).
  const asked = await db.selectDistinct({ id: sql<string>`coalesce(${bookings.mainBookingId}, ${bookings.id})`, userId: bookings.hostUserId }).from(bookings).where(and(eq(bookings.hostMembershipId, membershipId), undecided))
  for (const r of asked) {
    try {
      await closeRequest(r.id, 'business', undefined, r.userId)
    } catch (error) {
      report(`Declining request ${r.id} for a removed member failed`, error)
    }
  }
  // A guest paying for a meeting that needs everyone was promised everyone, so that hold goes too.
  const held = db.select({ id: bookings.mainBookingId }).from(bookings).where(and(eq(bookings.hostMembershipId, membershipId), eq(bookings.status, 'pending_payment'), isNotNull(bookings.mainBookingId)))
  await db.update(bookings).set({ status: 'expired' }).where(and(or(eq(bookings.hostMembershipId, membershipId), inArray(bookings.id, held)), eq(bookings.status, 'pending_payment')))
  const upcoming = await db.select().from(bookings).where(and(eq(bookings.hostMembershipId, membershipId), eq(bookings.status, 'confirmed'), isNull(bookings.sessionId), gt(bookings.endsAt, now))).orderBy(bookings.startsAt)
  let cancelled = 0
  let withoutThem = 0
  const handed = new Map<string, number>()
  const load = takers.length && upcoming.length ? await upcomingByMember(upcoming[0].businessId, now) : new Map<string, number>()
  for (const b of upcoming) {
    const { id } = b
    try {
      // An old coaching session (D-136) isn't something to hand over. The database wants to know what became of its credits.
      if (b.coachingClientId) {
        const [session] = await db.update(bookings).set({ status: 'cancelled', cancelledBy: 'business', cancelledAt: now, creditCancellationOutcome: 'released' })
          .where(and(eq(bookings.id, id), eq(bookings.status, 'confirmed'), isNull(bookings.attendedAt))).returning()
        if (session) {
          cancelled++
          await afterBookingCancelled(session)
        }
        continue
      }
      if (b.mainBookingId || (await extraHosts(id)).length) {
        if (await leaveTogether(b)) withoutThem++
        continue
      }
      if (takers.length && b.startsAt > now) {
        const group = b.bookingPageId ? (await hostsOf({ id: b.bookingPageId, hostMembershipId: null })).map((h) => h.id) : []
        const order = fairestFirst(takers, load).sort((x, y) => Number(group.includes(y)) - Number(group.includes(x)))
        const taker = await handOver(b, order, now, ownPlace.has(b.bookingPageId ?? '')).catch((error) => {
          report(`Handing over booking ${id} failed`, error)
          return null
        })
        if (taker) {
          handed.set(taker, (handed.get(taker) ?? 0) + 1)
          load.set(taker, (load.get(taker) ?? 0) + 1)
          continue
        }
      }
      if ((await cancelBooking(id, 'business', now)).ok) cancelled++
    } catch (error) {
      report(`Cancelling booking ${id} for a removed member failed`, error)
    }
  }
  return { cancelled, handed, withoutThem, total: upcoming.length }
}

// ── Guest views ──────────────────────────────────────────────────────────────────────────────────────

/** What the confirmation and manage pages show. Check for a guestToken first: a booking ID proves nothing. */
export async function bookingView(bookingId: string) {
  const c = await context(bookingId)
  if (!c || c.booking.coachingClientId || isWholeGroup(c)) return null
  const page = c.booking.bookingPageId ? (await adminDb().select().from(bookingPages).where(eq(bookingPages.id, c.booking.bookingPageId)).limit(1))[0] : undefined
  return { booking: c.booking as Booking, business: c.business, hostName: c.hosts, page, oneOff: c.oneOff }
}

/**
 * Someone connected Google Calendar (D-078): the ready-made meeting on their personal account now gets a
 * Google Meet link for each booking. Only while it still has the note it came with; anything they wrote or
 * chose themselves is left alone. Returns whether it changed.
 */
export async function switchReadyMadeToMeet(userId: string, db: Exec = adminDb()) {
  const own = db.select({ id: memberships.id }).from(memberships).innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.userId, userId), eq(businesses.kind, 'personal')))
  const changed = await db.update(bookingPages).set({ locationType: 'google_meet', locationDetail: null, updatedAt: sql`now()` })
    .where(and(inArray(bookingPages.hostMembershipId, own), eq(bookingPages.locationType, 'video_link'), eq(bookingPages.locationDetail, READY_MADE_NOTE)))
    .returning({ id: bookingPages.id })
  return changed.length > 0
}

// ── Emails that couldn't be sent (D-123) ────────────────────────────────────────────────────────────────

const UNSENT_PER_RUN = 100
const UNSENT_RUN_MS = 10_000
/** Longer than a run can take, so two that overlap don't both send one. */
const UNSENT_AGAIN_MS = 10 * 60_000
/** Long enough for our daily limit to start over, or for Resend to be put right. */
const UNSENT_KEEP_MS = 3 * DAY_MS

/**
 * Sends the emails about bookings that couldn't go out at the time, oldest first. One that's out of date is dropped:
 * its booking has changed since, or has already started. If one still can't be sent the rest couldn't be either, so
 * they wait for the next run, which starts with the others.
 */
export async function sendUnsentEmails(now = new Date()) {
  const result = { sent: 0, dropped: 0, failed: 0 }
  if (!isEmailConfigured) return result
  const db = adminDb()
  const due = lte(unsentEmails.nextTryAt, now)
  const waiting = await db.select({ key: unsentEmails.key }).from(unsentEmails).where(due).orderBy(unsentEmails.nextTryAt, unsentEmails.key).limit(UNSENT_PER_RUN)
  const stopAt = Date.now() + UNSENT_RUN_MS
  for (const { key } of waiting) {
    if (Date.now() > stopAt) break
    const [email] = await db.update(unsentEmails).set({ nextTryAt: new Date(now.getTime() + UNSENT_AGAIN_MS) }).where(and(eq(unsentEmails.key, key), due)).returning()
    if (!email) continue
    const [b] = await db.select().from(bookings).where(eq(bookings.id, email.bookingId)).limit(1)
    const current = b && bookingState(b) === email.bookingState && (isOff(b) || b.startsAt > now)
    const delivery = current ? await deliverEmail(email.recipient, email.message, { replyTo: email.replyTo, idempotencyKey: key }) : null
    if (delivery === 'failed' && email.createdAt.getTime() > now.getTime() - UNSENT_KEEP_MS) {
      result.failed++
      break
    }
    if (delivery === 'failed') report(`Gave up on an email about booking ${email.bookingId}: it couldn’t be sent for days`)
    if (delivery === 'sent') result.sent++
    else result.dropped++
    await db.delete(unsentEmails).where(eq(unsentEmails.key, key))
  }
  return result
}

// ── Reminders ────────────────────────────────────────────────────────────────────────────────────────

const REMINDERS_PER_RUN = 200
/** Stop starting new reminders after this long; the next run picks up the rest. */
const REMINDER_RUN_MS = 45_000

/** For a booking that gets a time now: reminders whose moment has already passed aren't sent. */
const remindersFrom = (start: Date, now: Date) => ({ reminderSentAt: null, reminderMinutes: Math.max(0, Math.ceil((start.getTime() - now.getTime()) / 60_000)) })

/** Reminders at or beyond this many minutes before the start are done with. Ones from before D-104 went out a day before. */
const remindedUpTo = sql`coalesce(${bookings.reminderMinutes}, case when ${bookings.reminderSentAt} is not null then ${DEFAULT_REMINDERS[0]}::int end, 2147483647)`

/**
 * Emails reminders before each call: a day ahead, or when its event type says (D-104). Run every 15 minutes or
 * so. Each booking is claimed (reminder_minutes set) just before its own email, so overlapping runs never send
 * twice, and one that can't be sent is let go for the next run instead of being lost (D-079). A reminder whose
 * moment had passed when they booked isn't sent: they just got the confirmation. If several are due at once,
 * only the last of them goes out.
 */
export async function sendDueReminders(now = new Date()) {
  const result = { sent: 0, failed: 0 }
  if (!isEmailConfigured) return result
  const db = adminDb()
  const due = and(
    eq(bookings.status, 'confirmed'),
    isNotNull(bookings.guestEmail),
    isNull(bookings.mainBookingId),
    // Old coaching sessions (D-136).
    isNull(bookings.coachingClientId),
    gt(bookings.startsAt, now),
    lte(bookings.startsAt, new Date(now.getTime() + MAX_LOOKAHEAD_DAYS * DAY_MS)),
    // Reminder emails are a paid-plan feature (D-072). Free bookings stay unclaimed, so a business
    // that upgrades before the call still gets its reminder sent.
    onPaidPlan(bookings.businessId),
  )
  const minutes = sql<number>`(select min(r.minutes) from unnest(coalesce(${bookingPages.reminders}, array[${DEFAULT_REMINDERS[0]}::int])) as r(minutes)
    where r.minutes < ${remindedUpTo}
      and ${bookings.startsAt} - r.minutes * interval '1 minute' <= ${now.toISOString()}::timestamptz
      and ${bookings.startsAt} - r.minutes * interval '1 minute' >= ${bookings.createdAt})`
  const waiting = await db.select({ id: bookings.id, startsAt: bookings.startsAt, minutes, before: { reminderSentAt: bookings.reminderSentAt, reminderMinutes: bookings.reminderMinutes } })
    .from(bookings).leftJoin(bookingPages, eq(bookingPages.id, bookings.bookingPageId))
    .where(and(due, sql`${minutes} is not null`)).orderBy(bookings.startsAt, bookings.id).limit(REMINDERS_PER_RUN)
  const stopAt = Date.now() + REMINDER_RUN_MS
  for (const { id, startsAt, minutes, before } of waiting) {
    if (Date.now() > stopAt) break
    const [claimed] = await db.update(bookings).set({ reminderSentAt: now, reminderMinutes: minutes })
      .where(and(eq(bookings.id, id), due, eq(bookings.startsAt, startsAt), sql`${minutes}::int < ${remindedUpTo}`)).returning({ startsAt: bookings.startsAt })
    if (!claimed) continue
    let failed = 0
    try {
      const c = await context(id)
      // Cancelled or moved in the last moment. Moving it makes it due again when the time comes.
      if (!c || c.booking.status !== 'confirmed' || c.booking.startsAt.getTime() !== claimed.startsAt.getTime()) continue
      const key = `remind:${id}:${claimed.startsAt.getTime()}:${minutes}`
      if (c.booking.guestEmail) {
        const delivery = await deliverEmail(c.booking.guestEmail, guestReminder(details(c, true), c.reminderNote), { replyTo: c.hostEmail, idempotencyKey: key })
        if (delivery === 'sent') result.sent++
        if (delivery === 'failed') failed++
      }
    } catch (error) {
      report('Sending a reminder failed', error)
      failed++
    }
    if (!failed) continue
    result.failed++
    // Anyone who did get theirs won't get it again: each email has its own key.
    await db.update(bookings).set(before).where(and(eq(bookings.id, id), eq(bookings.reminderSentAt, now), eq(bookings.reminderMinutes, minutes)))
  }
  return result
}

// ── Emails an event type sends by itself (D-158) ─────────────────────────────────────────────────────

const AUTO_EMAILS_PER_RUN = 200
const AUTO_EMAIL_RUN_MS = 30_000

/** The key their stop links are made with, apart from every other kind of link. */
const stopKey = () => {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'stop email links') : null
}
function stopLinks(bookingId: string) {
  const key = stopKey()
  const token = key && manageToken(bookingId, key)
  return token ? { url: `${siteUrl}/s/${token}`, post: `${siteUrl}/api/stop/${token}` } : undefined
}

/** Whose emails a stop link stops, and for which address. */
export async function stopLink(token: string) {
  const key = stopKey()
  const id = key && verifyManageToken(token, key)
  if (!id) return null
  const [row] = await adminDb().select({ businessId: bookings.businessId, email: bookings.guestEmail, business: { name: businesses.name, slug: businesses.slug, kind: businesses.kind, logoPath: businesses.logoPath }, stopped: emailStops.createdAt })
    .from(bookings).innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .leftJoin(emailStops, and(eq(emailStops.businessId, bookings.businessId), sql`${emailStops.email} = lower(${bookings.guestEmail})`))
    .where(eq(bookings.id, id))
  return row?.email ? { ...row, email: row.email.toLowerCase(), stopped: row.stopped !== null } : null
}

/** Asking twice changes nothing. */
export async function stopEmails(token: string) {
  const found = await stopLink(token)
  if (!found) return false
  await adminDb().insert(emailStops).values({ businessId: found.businessId, email: found.email }).onConflictDoNothing()
  return true
}
export async function resumeEmails(token: string) {
  const found = await stopLink(token)
  if (!found) return false
  await adminDb().delete(emailStops).where(and(eq(emailStops.businessId, found.businessId), eq(emailStops.email, found.email)))
  return true
}

/** Where they'd book the same thing again, or anything else if that's not on offer now. */
const samePageUrl = (c: Ctx) => (c.page?.active && !c.page.archivedAt && !c.page.forClientLink ? `${siteUrl}${bookingPath(c.business.slug, c.page.slug)}` : bookAgainUrl(c))

/**
 * Sends what's due of the emails event types send by themselves, on the paid plans. Each is claimed (booking_emails)
 * before it's sent, so overlapping runs never send one twice, and let go if it couldn't be sent. What happened before
 * the host turned an email on doesn't send it, and neither does something from days ago, say after a plan came back.
 */
export async function sendAutoEmails(now = new Date()) {
  const result = { sent: 0, failed: 0 }
  if (!isEmailConfigured) return result
  const db = adminDb()
  const at = now.toISOString()
  // `e.at` is when what it's about happened, or happens; `e.due` when it should go.
  const due = (bookingId?: string) => sql`
    from public.booking_pages p
    cross join lateral jsonb_array_elements(p.emails) as j(email)
    join public.bookings bk on bk.booking_page_id = p.id
    cross join lateral (select j.email->>'on' as moment, case j.email->>'on'
        when 'booked' then greatest(bk.created_at, bk.approved_at, bk.paid_at) when 'before' then bk.starts_at
        when 'after' then bk.ends_at when 'cancelled' then bk.cancelled_at else bk.no_show_at end as at) m
    cross join lateral (select m.at + (case m.moment when 'before' then -1 else 1 end) * (j.email->>'minutes')::float8 * interval '1 minute' as due, to_timestamp((j.email->>'since')::float8 / 1000) as since) e
    cross join lateral (select (j.email->>'id') || case m.moment when 'before' then '@' || extract(epoch from bk.starts_at)::bigint else '' end as key) k
    where p.emails <> '[]'::jsonb ${bookingId ? sql`and bk.id = ${bookingId}::uuid` : sql``}
      and bk.guest_email is not null and bk.main_booking_id is null and bk.coaching_client_id is null
      and bk.status = case m.moment when 'cancelled' then 'cancelled' else 'confirmed' end
      -- Requests nobody accepted, and bookings nobody paid for, were never on.
      and not (bk.needs_approval and bk.approved_at is null) and bk.payment_status <> 'pending'
      and case m.moment when 'booked' then bk.ends_at > ${at}::timestamptz when 'before' then bk.starts_at > ${at}::timestamptz and e.due >= greatest(bk.created_at, bk.approved_at, bk.paid_at)
        when 'after' then bk.no_show_at is null else true end
      and e.due <= ${at}::timestamptz and e.due > ${at}::timestamptz - case m.moment when 'before' then interval '3 hours' else interval '2 days' end
      and (case m.moment when 'before' then e.due else m.at end) >= e.since
      and ${onPaidPlan(sql`bk.business_id`)}
      and (m.moment not in ('after', 'cancelled', 'no_show') or not exists (select 1 from public.email_stops s where s.business_id = bk.business_id and s.email = lower(bk.guest_email)))
      -- Nobody's asked to book again who already has.
      and not (m.moment in ('after', 'cancelled', 'no_show') and j.email->'again' = 'true'::jsonb and exists (
        select 1 from public.bookings n where n.business_id = bk.business_id and lower(n.guest_email) = lower(bk.guest_email) and n.id <> bk.id and n.starts_at > ${at}::timestamptz and n.status in ('confirmed', 'requested')))
      and not exists (select 1 from public.booking_emails d where d.booking_id = bk.id and d.key = k.key)`
  const waiting = await db.execute<{ id: string; key: string; email: unknown }>(sql`select bk.id, k.key, j.email ${due()} order by e.due, bk.id limit ${AUTO_EMAILS_PER_RUN}`)
  const stopAt = Date.now() + AUTO_EMAIL_RUN_MS
  for (const { id, key, email: raw } of waiting) {
    if (Date.now() > stopAt) break
    // Still due: cancelled, moved, stopped or sent by another run since we looked, it isn't.
    const claimed = await db.execute(sql`insert into public.booking_emails (booking_id, key) select bk.id, k.key ${due(id)} and k.key = ${key} on conflict do nothing returning key`)
    if (!claimed.length) continue
    const email = parseAutoEmail(raw)
    let sent: Awaited<ReturnType<typeof deliverEmail>> = 'refused'
    try {
      const c = email && await context(id)
      if (c?.booking.guestEmail) sent = await deliverEmail(c.booking.guestEmail, automaticEmail(details(c, true), email!, { book: samePageUrl(c), stop: stopLinks(id) }), { replyTo: c.hostEmail, idempotencyKey: `auto:${id}:${key}` })
    } catch (error) {
      report('Sending an automatic email failed', error)
      sent = 'failed'
    }
    if (sent === 'sent') result.sent++
    if (sent !== 'failed') continue
    result.failed++
    await db.delete(bookingEmails).where(and(eq(bookingEmails.bookingId, id), eq(bookingEmails.key, key)))
  }
  return result
}

/** The host says whether the guest came (D-158). Only once it has started, and for one guest at a time. */
export async function setNoShow(bookingId: string, noShow: boolean, now = new Date()): Promise<boolean> {
  const done = await adminDb().update(bookings).set({ noShowAt: noShow ? sql`coalesce(${bookings.noShowAt}, ${now.toISOString()}::timestamptz)` : null })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'confirmed'), lte(bookings.startsAt, now), isNull(bookings.places), isNull(bookings.mainBookingId), isNull(bookings.coachingClientId))).returning({ id: bookings.id })
  return done.length > 0
}

/** Times held for guests who left without paying, or whose host never answered, stop blocking other people (D-079, D-105). */
export async function expireOldHolds(now = new Date()) {
  const expired = await adminDb().update(bookings).set({ status: 'expired' })
    .where(lapsed(now)).returning({ id: bookings.id })
  return expired.length
}
