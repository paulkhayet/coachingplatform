import 'server-only'
import { and, eq, getTableColumns, inArray, isNotNull, or } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, eventTypeTemplateTargets, eventTypeTemplates, memberships, profiles, routingForms, teamGroupMembers, teamGroups } from '@/db/schema'
import type { settings } from '@/app/app/booking-pages/save'
import { workspacePlan } from '@/lib/billing/server'
import { slugify } from '@/lib/validation'
import { lockedParts, lockedSettings, type TemplatePart } from './template-parts'

type Tx = Parameters<Parameters<AdminDb['transaction']>[0]>[0]
export type TemplateSettings = Omit<ReturnType<typeof settings>, 'slug'>
export interface TemplateInput {
  settings: TemplateSettings
  slug: string
  locked: TemplatePart[]
  everyone: boolean
  people: string[]
  groups: string[]
}

const names = getTableColumns(bookingPages)

/** "intro-call" for Ana López → "intro-call-ana-lopez", then "intro-call-ana-lopez-2", within the 50 characters a link can have. */
export function personSlug(slug: string, person: string, taken: Set<string>) {
  const who = slugify(person).slice(0, 30).replace(/-+$/, '') || 'team'
  for (let n = 1; ; n++) {
    const end = n === 1 ? `-${who}` : `-${who}-${n}`
    const next = `${slug.slice(0, 50 - end.length).replace(/-+$/, '')}${end}`
    if (!taken.has(next)) return next
  }
}

/** Makes or changes a template, and with it every copy (D-157). Null when it's gone. */
export async function saveTemplate(business: { id: string; canGive: boolean }, input: TemplateInput, { id, by, db = adminDb() }: { id?: string; by?: string; db?: AdminDb } = {}): Promise<string | null> {
  const locked = lockedParts(input.locked, input.settings.places)
  const row = {
    title: input.settings.title, slug: input.slug, settings: input.settings as unknown as Record<string, unknown>, locked, everyone: input.everyone,
    lockedColumns: lockedSettings(locked).map((k) => names[k].name), updatedAt: new Date(),
  }
  return twice(() => db.transaction(async (tx) => {
    const [saved] = id
      ? await tx.update(eventTypeTemplates).set(row).where(and(eq(eventTypeTemplates.id, id), eq(eventTypeTemplates.businessId, business.id))).returning({ id: eventTypeTemplates.id })
      : await tx.insert(eventTypeTemplates).values({ ...row, businessId: business.id, createdBy: by }).returning({ id: eventTypeTemplates.id })
    if (!saved) return null
    await tx.delete(eventTypeTemplateTargets).where(eq(eventTypeTemplateTargets.templateId, saved.id))
    // Only people and groups of this business: anything else sent along is left out.
    const [people, groups] = [
      input.people.length ? await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.businessId, business.id), inArray(memberships.id, input.people))) : [],
      input.groups.length ? await tx.select({ id: teamGroups.id }).from(teamGroups).where(and(eq(teamGroups.businessId, business.id), inArray(teamGroups.id, input.groups))) : [],
    ]
    const targets = [...people.map((p) => ({ membershipId: p.id })), ...groups.map((g) => ({ groupId: g.id }))]
    if (targets.length) await tx.insert(eventTypeTemplateTargets).values(targets.map((t) => ({ ...t, templateId: saved.id, businessId: business.id })))
    await give(tx, saved.id, business.canGive, true)
    return saved.id
  }))
}

/**
 * Brings every copy in a business in line with who's on the team and in its groups now: whoever has joined gets theirs, and
 * whoever a template isn't for any more keeps theirs, without the locks. Call it whenever either of those changes.
 */
export async function giveTemplates(business: { id: string; canGive: boolean }, db: AdminDb = adminDb()): Promise<void> {
  const all = await db.select({ id: eventTypeTemplates.id }).from(eventTypeTemplates).where(eq(eventTypeTemplates.businessId, business.id))
  for (const { id } of all) await twice(() => db.transaction((tx) => give(tx, id, business.canGive, false)))
}

/** The same, after a change to the team that has gone through already. A template that can't be given never undoes that. */
export async function teamChanged(businessId: string): Promise<void> {
  try {
    await giveTemplates({ id: businessId, canGive: (await workspacePlan(businessId)).plan === 'team' })
  } catch (error) {
    console.error('giveTemplates', error)
  }
}

/** Someone else took the same link at that moment. */
async function twice<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (((error as { cause?: { code?: string } }).cause ?? (error as { code?: string })).code !== '23505') throw error
    return run()
  }
}

async function give(tx: Tx, templateId: string, canGive: boolean, changed: boolean) {
  const [t] = await tx.select().from(eventTypeTemplates).where(eq(eventTypeTemplates.id, templateId)).for('update')
  if (!t) return
  const settings = t.settings as unknown as TemplateSettings
  const copies = await tx.select({ id: bookingPages.id, host: bookingPages.hostMembershipId, status: memberships.status }).from(bookingPages)
    .innerJoin(memberships, eq(memberships.id, bookingPages.hostMembershipId)).where(eq(bookingPages.templateId, templateId))
  // Who it's for: people who take bookings, chosen themselves or through a group.
  const people = await tx.selectDistinctOn([memberships.id], { id: memberships.id, name: profiles.fullName, groupId: teamGroupMembers.groupId }).from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.userId))
    .leftJoin(eventTypeTemplateTargets, eq(eventTypeTemplateTargets.templateId, templateId))
    .leftJoin(teamGroupMembers, and(eq(teamGroupMembers.membershipId, memberships.id), eq(teamGroupMembers.groupId, eventTypeTemplateTargets.groupId)))
    .where(and(eq(memberships.businessId, t.businessId), eq(memberships.status, 'active'), eq(memberships.coaches, true),
      t.everyone ? undefined : or(eq(eventTypeTemplateTargets.membershipId, memberships.id), isNotNull(teamGroupMembers.groupId))))
    // Given through a group, it goes on that group's page.
    .orderBy(memberships.id, teamGroupMembers.groupId)

  // Someone who has left the team keeps theirs as it is, in case they come back.
  const release = copies.filter((c) => c.status === 'active' && !people.some((p) => p.id === c.host)).map((c) => c.id)
  if (release.length) await tx.update(bookingPages).set({ templateId: null, updatedAt: new Date() }).where(inArray(bookingPages.id, release))
  const fixed = !changed ? {} : Object.fromEntries(lockedSettings(t.locked as TemplatePart[]).filter((k) => Object.hasOwn(settings, k)).map((k) => [k, settings[k as keyof TemplateSettings]]))
  if (Object.keys(fixed).length) await tx.update(bookingPages).set({ ...fixed, updatedAt: new Date() }).where(eq(bookingPages.templateId, templateId))

  const missing = canGive ? people.filter((p) => !copies.some((c) => c.host === p.id)) : []
  if (!missing.length) return
  const taken = new Set([
    ...await tx.select({ slug: bookingPages.slug }).from(bookingPages).where(eq(bookingPages.businessId, t.businessId)),
    ...await tx.select({ slug: teamGroups.slug }).from(teamGroups).where(eq(teamGroups.businessId, t.businessId)),
    ...await tx.select({ slug: routingForms.slug }).from(routingForms).where(eq(routingForms.businessId, t.businessId)),
  ].map((s) => s.slug))
  await tx.insert(bookingPages).values(missing.map((p) => {
    const slug = personSlug(t.slug, p.name ?? '', taken)
    taken.add(slug)
    return { ...settings, businessId: t.businessId, templateId, slug, hostMembershipId: p.id, groupId: p.groupId, active: true }
  }))
}

/** Takes a template away. The copies stay with the people who have them, as ordinary event types of their own. */
export async function deleteTemplate(businessId: string, id: string, db: AdminDb = adminDb()): Promise<boolean> {
  const gone = await db.delete(eventTypeTemplates).where(and(eq(eventTypeTemplates.id, id), eq(eventTypeTemplates.businessId, businessId))).returning({ id: eventTypeTemplates.id })
  return gone.length > 0
}
