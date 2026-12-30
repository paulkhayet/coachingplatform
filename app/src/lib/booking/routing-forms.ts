import 'server-only'
import { cache } from 'react'
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPageHosts, bookingPages, businesses, memberships, profiles, routingForms, routingResponses, type BookingAnswer, type Destination } from '@/db/schema'
import { SLUG_PATTERN } from '@/lib/validation'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import { ruleFor, type RoutingFormInput } from './routing'
import { PAGE_SLUG_PATTERN } from './schemas'
import { findPublicPage, type Host, type PublicPage } from './server'

// Routing forms (D-165). Only this file reads and writes them, so whoever calls it checks who's asking.
// Guests' answers stay here. The booking page only gets a token for them, so they're never in a link.

export type RoutingForm = typeof routingForms.$inferSelect

export const formsOf = (businessId: string) => adminDb().select().from(routingForms).where(eq(routingForms.businessId, businessId)).orderBy(routingForms.name)

export const formOf = cache(async (businessId: string, id: string) => {
  const [form] = await adminDb().select().from(routingForms).where(and(eq(routingForms.businessId, businessId), eq(routingForms.id, id)))
  return form ?? null
})

/** An event type a form can send guests to. */
export interface RouteTarget {
  id: string
  title: string
  slug: string
  active: boolean
  /** Who takes turns, or the one person whose it is. Empty when guests can't be sent to one person there. */
  hosts: { id: string; name: string }[]
  /** Several people take turns. */
  shared: boolean
}

/** A form can only choose the person where people take turns: otherwise it's always the same one, or everybody. */
const takesTurns = (page: Pick<typeof bookingPages.$inferSelect, 'hostMembershipId' | 'needsEveryone' | 'places'>) => !page.hostMembershipId && !page.needsEveryone && !page.places

export async function routeTargets(businessId: string): Promise<RouteTarget[]> {
  const db = adminDb()
  const nameOf = { id: memberships.id, name: sql<string>`coalesce(${profiles.fullName}, ${profiles.email}, 'Unnamed')` }
  const pages = await db.select({ id: bookingPages.id, title: bookingPages.title, slug: bookingPages.slug, active: bookingPages.active, hostMembershipId: bookingPages.hostMembershipId, needsEveryone: bookingPages.needsEveryone, places: bookingPages.places })
    .from(bookingPages).where(and(eq(bookingPages.businessId, businessId), eq(bookingPages.forClientLink, false), isNull(bookingPages.archivedAt))).orderBy(bookingPages.title, bookingPages.createdAt)
  const shared = pages.filter(takesTurns).map((p) => p.id)
  const [people, hosts] = await Promise.all([
    db.select(nameOf).from(memberships).innerJoin(profiles, eq(profiles.id, memberships.userId)).where(and(eq(memberships.businessId, businessId), eq(memberships.status, 'active'))),
    shared.length ? db.select({ page: bookingPageHosts.bookingPageId, ...nameOf }).from(bookingPageHosts)
      .innerJoin(memberships, and(eq(memberships.id, bookingPageHosts.membershipId), eq(memberships.status, 'active'))).innerJoin(profiles, eq(profiles.id, memberships.userId))
      .where(inArray(bookingPageHosts.bookingPageId, shared)).orderBy(memberships.createdAt) : [],
  ])
  return pages.map((p) => ({
    id: p.id, title: p.title, slug: p.slug, active: p.active, shared: !p.hostMembershipId,
    hosts: p.hostMembershipId ? people.filter((m) => m.id === p.hostMembershipId) : hosts.filter((h) => h.page === p.id).map(({ id, name }) => ({ id, name })),
  }))
}

/** Every event type and person it sends guests to has to be this business's. */
function belongs(input: RoutingFormInput, targets: RouteTarget[]) {
  return [...input.rules.map((r) => r.to), input.fallback].every((to) => {
    if (to.kind !== 'page') return true
    const page = targets.find((t) => t.id === to.pageId)
    return Boolean(page && (!to.hostId || page.hosts.some((h) => h.id === to.hostId)))
  })
}

/** Makes a form, or with an `id` changes it. Null when there's no such form, and `false` when it sends guests somewhere that isn't theirs. */
export async function saveForm(businessId: string, input: RoutingFormInput, { id, by }: { id?: string; by: string }): Promise<string | null | false> {
  if (!belongs(input, await routeTargets(businessId))) return false
  const db = adminDb()
  const [saved] = id
    ? await db.update(routingForms).set({ ...input, updatedAt: new Date() }).where(and(eq(routingForms.businessId, businessId), eq(routingForms.id, id))).returning({ id: routingForms.id })
    : await db.insert(routingForms).values({ ...input, businessId, createdBy: by }).returning({ id: routingForms.id })
  return saved?.id ?? null
}

export async function deleteForm(businessId: string, id: string) {
  return (await adminDb().delete(routingForms).where(and(eq(routingForms.businessId, businessId), eq(routingForms.id, id))).returning({ id: routingForms.id })).length > 0
}

// ── For guests ───────────────────────────────────────────────────────────────────────────────────────

export interface PublicForm {
  form: RoutingForm
  business: PublicPage['business']
}

export const findPublicForm = cache(async (businessSlug: string, slug: string): Promise<PublicForm | null> => {
  if (!SLUG_PATTERN.test(businessSlug) || !PAGE_SLUG_PATTERN.test(slug)) return null
  const [row] = await adminDb().select({ form: routingForms, business: { id: businesses.id, name: businesses.name, slug: businesses.slug, timezone: businesses.timezone, logoPath: businesses.logoPath, websiteUrl: businesses.websiteUrl, kind: businesses.kind } })
    .from(routingForms).innerJoin(businesses, eq(businesses.id, routingForms.businessId))
    .where(and(eq(businesses.slug, businessSlug), eq(routingForms.slug, slug)))
  return row ?? null
})

/** How long the answers go along to a booking page. After that the guest is asked for their name again, like anyone else. */
const CARRY_MS = 24 * 60 * 60_000

function key() {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'routing form answers') : null
}

export type Sent =
  | { kind: 'page'; slug: string; token: string | null }
  | { kind: 'message'; text: string }
  | { kind: 'url'; url: string }
  /** Nowhere it sends people works any more, so they see everything there is to book. */
  | { kind: 'home' }

/** Keeps a guest's answers and says where they go. An event type that can't be booked any more counts as no match. */
export async function sendGuest({ form, business }: PublicForm, contact: { name: string; email: string }, answers: BookingAnswer[], startId: string | null = null): Promise<Sent> {
  const rule = ruleFor(form.rules, answers)
  let to: Destination | null = null
  let page: PublicPage | null = null
  for (const wanted of [rule?.to, form.fallback]) {
    if (!wanted) continue
    if (wanted.kind === 'page') {
      page = await pageById(business.slug, wanted.pageId)
      if (!page) continue
    }
    to = wanted
    break
  }
  const host = to?.kind === 'page' && page && to.hostId && takesTurns(page.page) ? page.hosts.find((h) => h.id === (to as { hostId?: string }).hostId) : undefined
  const [saved] = await adminDb().insert(routingResponses).values({
    businessId: business.id, formId: form.id, startId, guestName: contact.name || null, guestEmail: contact.email || null, answers,
    // When the rule's own event type is gone, the fallback decided.
    ruleId: rule && to === rule.to ? rule.id : null, kind: to?.kind ?? 'page', bookingPageId: page?.page.id ?? null, hostMembershipId: host?.id ?? null,
  }).returning({ id: routingResponses.id })
  if (!to) return { kind: 'home' }
  if (to.kind !== 'page') return to
  const k = key()
  return { kind: 'page', slug: page!.page.slug, token: k && manageToken(saved.id, k) }
}

async function pageById(businessSlug: string, id: string) {
  const [row] = await adminDb().select({ slug: bookingPages.slug }).from(bookingPages).where(and(eq(bookingPages.id, id), eq(bookingPages.active, true)))
  return row ? findPublicPage(businessSlug, row.slug) : null
}

/** What came along from a form. */
export interface Carried {
  id: string
  token: string
  name: string
  email: string
  answers: BookingAnswer[]
  /** Who the form chose for them, on the event type it sent them to. */
  host?: Host
}

/** The answers a guest gave on their way to this event type, from the token in their link. */
export async function carriedTo(pub: PublicPage, token: string | undefined, now = new Date()): Promise<Carried | null> {
  const k = key()
  const id = token && k ? verifyManageToken(token, k) : null
  if (!id) return null
  const [r] = await adminDb().select().from(routingResponses).where(and(eq(routingResponses.id, id), eq(routingResponses.businessId, pub.business.id), gt(routingResponses.createdAt, new Date(now.getTime() - CARRY_MS))))
  if (!r) return null
  const host = r.hostMembershipId && r.bookingPageId === pub.page.id && takesTurns(pub.page) ? pub.hosts.find((h) => h.id === r.hostMembershipId) : undefined
  return { id, token: token!, name: r.guestName ?? '', email: r.guestEmail ?? '', answers: r.answers, host }
}

/** For the form's results: what they went on to book first. */
export async function answersBooked(id: string, bookingId: string) {
  await adminDb().update(routingResponses).set({ bookingId }).where(and(eq(routingResponses.id, id), isNull(routingResponses.bookingId)))
}
