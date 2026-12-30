'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { copySlug, copyTitle } from '@/lib/booking/copies'
import { formsOf } from '@/lib/booking/routing-forms'
import { justOne, type ChosenHosts } from '@/lib/booking/hosting'
import { parseAfterLinks } from '@/lib/booking/after-booking'
import { sampleAutomatic, sampleEmailSchema, sampleReminder, sampleSchema, type ReminderSample } from '@/lib/booking/reminder-sample'
import { parseLengths } from '@/lib/booking/lengths'
import { canAssignHosts } from '@/lib/roles'
import { upgradeMessage } from '@/lib/billing/plans'
import { pagesInTheWay, swapActivePages, workspacePlan, type ActivePage } from '@/lib/billing/server'
import { deliverEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { allow } from '@/lib/rate-limit'
import { groupsOf, groupsToChoose } from '../team/groups/data'
import { isPart } from '@/lib/booking/template-parts'
import { typeAccess, type TypeRow } from './access'
import { defaultsFrom, fillIn, type PageRow } from './defaults'
import { hostSettings, sharedHosts, swapsWith } from './hosts'
import { senderLook } from './look'
import { columns, planErrors, read, readHosts, saveHosts, type BookingPageState } from './save'

// Booking pages are written with the signed-in user's Supabase client, so row-level security decides
// who may create or change them (a coach for their own pages; owners and administrators for any). Client links'
// settings are in the same table, and have actions of their own (D-138).

const NOT_YOURS = 'You can’t change this event type. Ask its host, or an owner or administrator.'

function dbError(error: { code?: string; message?: string } | null, raw: Record<string, string>): BookingPageState {
  if (error?.message === 'A group has that link') return { errors: { slug: 'One of your team’s groups has that link. Try another.' }, values: raw }
  if (error?.message === 'A form has that link') return { errors: { slug: 'One of your routing forms has that link. Try another.' }, values: raw }
  if (error?.message === 'Only people in a group can add to it') return { message: 'You’re not in that group, so you can’t put this in it.', values: raw }
  if (error?.message === 'You can\'t give this event type to that person') return { errors: { host: 'Choose people from its group, or yourself.' }, values: raw }
  if (error?.message?.includes('template')) return { message: 'The template this comes from has just changed. Reload the page, then try again.', values: raw }
  if (error?.code === '42501') return { message: 'You can’t set this up with those hosts. Host it yourself, or ask an owner or administrator.', values: raw }
  if (error?.code === '23505') return { errors: { slug: 'You already have an event type with that link, maybe an archived one. Try another.' }, values: raw }
  return { message: 'We couldn’t save this. Try again in a moment.', values: raw }
}

/** The group it goes in (D-152). Nothing when the form didn't ask, so it stays where it is. The database checks who may choose which. */
function groupChoice(formData: FormData): { group_id?: string | null } {
  const asked = formData.get('groupId')
  return typeof asked === 'string' ? { group_id: z.uuid().safeParse(asked).success ? asked : null } : {}
}

export async function createBookingPage(_prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { membership, business } = workspace
  const { values: base, errors, data: parsed } = read(formData)
  const hosts = await readHosts(formData, await (await typeAccess(workspace)).hosts(), { guestsChoose: !parsed?.places })
  const raw = { ...base, ...hosts.values }
  if (hosts.error) errors.host = hosts.error
  if (!parsed || hosts.error) return { errors, values: raw }
  const limited = await planErrors(workspace, parsed, undefined, hosts.host)
  if (limited.message || Object.keys(limited.errors).length) return { errors: limited.errors, message: limited.message, full: Boolean(limited.message), values: raw }
  const host = hosts.host ?? justOne(membership.id)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('booking_pages')
    .insert({ ...columns(parsed), ...groupChoice(formData), active: parsed.active, business_id: business.id, host_membership_id: host.id, needs_everyone: host.everyone, guest_picks: host.guestPicks })
    .select('id')
    .single<{ id: string }>()
  if (error || !data) return dbError(error, raw)
  if (host.people.length && !(await saveHosts(supabase, data.id, host.people))) {
    // Without its coaches a shared page can't be booked; don't leave it live half-made.
    await supabase.from('booking_pages').update({ active: false }).eq('id', data.id)
    redirect(`/app/booking-pages/${data.id}?hosts=failed`)
  }
  revalidatePath('/app/booking-pages')
  redirect(`/app/booking-pages/${data.id}?${parsed.active ? 'live' : 'saved'}=1`)
}

export async function updateBookingPage(id: string, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { business } = workspace
  const supabase = await createClient()
  const [access, { data: page }] = await Promise.all([typeAccess(workspace), z.uuid().safeParse(id).success ? supabase.from('booking_pages').select('*, template:event_type_templates(title, locked, locked_columns)').eq('id', id).eq('business_id', business.id).eq('for_client_link', false).maybeSingle<PageRow & { template: { title: string; locked: string[]; locked_columns: string[] } | null }>() : { data: null }])
  // What a template keeps the same isn't sent, or taken from the form (D-157).
  if (page?.template) fillIn(formData, defaultsFrom(page), page.template.locked.filter(isPart))
  const { values: base, errors, data: parsed } = read(formData)
  if (!page || !access.canEdit(page)) return { message: NOT_YOURS, values: base }
  const hosts = await readHosts(formData, await access.hosts({ ...page, hosts: (await sharedHosts(business.id)).get(id) ?? [] }), { guestsChoose: !parsed?.places })
  const raw = { ...base, ...hosts.values }
  if (hosts.error) errors.host = hosts.error
  if (!parsed || hosts.error) return { errors, values: raw }
  const limited = await planErrors(workspace, parsed, id, hosts.host)
  if (limited.message || Object.keys(limited.errors).length) return { errors: limited.errors, message: limited.message, full: Boolean(limited.message), values: raw }
  const { data, error } = await supabase
    .from('booking_pages')
    // Saving never turns one off, even from a tab that was open before someone turned it on.
    .update({ ...Object.fromEntries(Object.entries(columns(parsed, page.emails ?? [])).filter(([column]) => !page.template?.locked_columns.includes(column))), ...groupChoice(formData), ...(parsed.active && !limited.swap ? { active: true } : {}), ...(hosts.host ? { host_membership_id: hosts.host.id, needs_everyone: hosts.host.everyone, guest_picks: hosts.host.guestPicks } : {}), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('business_id', business.id)
    .eq('for_client_link', false)
    .is('archived_at', null)
    .select('id')
  if (error) return dbError(error, raw)
  if (!data?.length) return { message: 'You can’t change this while it’s archived.', values: raw }
  // Existing bookings stay with the coach they were made with.
  if (hosts.host && !(await saveHosts(supabase, id, hosts.host.people))) return { message: 'Saved, but we couldn’t update the group of hosts. Try again.', values: raw }
  if (limited.swap && !(await swapActivePages(business.id, id, limited.swap.id))) return { message: 'Saved, but we couldn’t turn it on. Try again.', values: raw }
  revalidatePath('/app/booking-pages')
  revalidatePath(`/app/booking-pages/${id}`)
  redirect(`/app/booking-pages/${id}?${parsed.active ? 'live' : 'saved'}=1${limited.swap ? `&off=${limited.swap.id}` : ''}`)
}

const accessSchema = z.array(z.object({ id: z.uuid(), canEdit: z.boolean() })).max(500)

/** Who else can see or change this event type (D-156). The database checks who may decide that. */
export async function saveAccess(id: string, _prev: { ok?: boolean; message?: string }, formData: FormData): Promise<{ ok?: boolean; message?: string }> {
  await requireWorkspace()
  let sent: unknown = null
  try {
    sent = JSON.parse(String(formData.get('people') ?? ''))
  } catch {
    // Refused below.
  }
  const people = accessSchema.safeParse(sent)
  if (!people.success || !z.uuid().safeParse(id).success) return failed
  const { error } = await (await createClient()).rpc('set_event_type_access', { p_booking_page_id: id, p_people: people.data.map((p) => ({ membership_id: p.id, can_edit: p.canEdit })) })
  if (error) return error.code === '42501' ? notAllowed : failed
  revalidatePath('/app/booking-pages', 'layout')
  return { ok: true, message: 'Saved.' }
}

// ── Turn on and off (D-129) ──────────────────────────────────────────────────────────────────────────

const notAllowed = { message: NOT_YOURS }
const failed = { message: 'That didn’t work. Try again in a moment.' }

export async function turnOnBookingPage(id: string): Promise<BookingPageState> {
  return setActive(id, true)
}

export async function turnOffBookingPage(id: string): Promise<BookingPageState> {
  return setActive(id, false)
}

async function setActive(id: string, active: boolean): Promise<BookingPageState> {
  const { business, membership } = await requireWorkspace()
  if (!z.uuid().safeParse(id).success) return notAllowed
  const supabase = await createClient()
  let swap: ActivePage | null = null
  if (active) {
    const { data: page } = await supabase.from('booking_pages').select('id, host_membership_id, group_id, template_id, active').eq('id', id).eq('business_id', business.id).eq('for_client_link', false).maybeSingle<TypeRow & { active: boolean }>()
    if (!page || !(await typeAccess({ business, membership })).canEdit(page)) return notAllowed
    const inTheWay = page.active ? null : await pagesInTheWay(business.id, id)
    swap = swapsWith(inTheWay, membership)
    if (inTheWay && !swap) return { message: upgradeMessage('bookingPages', business.kind === 'personal') }
    // On, but with nobody to host it, its link still wouldn't work.
    const { data: host } = page.host_membership_id ? await supabase.from('memberships').select('id').eq('id', page.host_membership_id).eq('status', 'active').maybeSingle() : { data: null }
    if (!host && !(await sharedHosts(business.id)).get(id)?.length) return { message: 'Open it and choose who hosts it first.' }
  }
  if (swap) {
    if (!(await swapActivePages(business.id, id, swap.id))) return failed
    revalidatePath('/app/booking-pages', 'layout')
    // Says which one went off, and marks it in the list.
    redirect(`/app/booking-pages?swapped=${swap.id}`)
  }
  // `updated_at` stays as it was. The form starts again when that changes, and would lose what's been typed.
  const { data, error } = await supabase.from('booking_pages').update({ active }).eq('id', id).eq('business_id', business.id).eq('for_client_link', false).is('archived_at', null).select('id')
  if (error) return failed
  if (!data?.length) return notAllowed
  revalidatePath('/app/booking-pages')
  revalidatePath(`/app/booking-pages/${id}`)
  return {}
}

// ── Duplicate and archive (D-082) ────────────────────────────────────────────────────────────────────

const COPIED = ['group_id', 'host_membership_id', 'needs_everyone', 'guest_picks', 'title', 'slug', 'description', 'duration_minutes', 'lengths', 'location_type', 'location_detail', 'min_notice_minutes', 'window_days', 'buffer_before_minutes', 'buffer_after_minutes', 'max_per_day', 'max_per_week', 'max_per_month', 'price_cents', 'refund_cutoff_hours', 'cancel_policy', 'after_url', 'after_links', 'questions', 'ask_notes', 'allow_others', 'needs_approval', 'unlisted', 'places', 'hours', 'reminders', 'reminder_note', 'emails'] as const

/** Makes a copy with its own link, turned off until its owner has looked it over. */
export async function duplicateBookingPage(id: string): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  if (!z.uuid().safeParse(id).success) return notAllowed
  const supabase = await createClient()
  const [{ data: page }, { data: slugs }, people] = await Promise.all([
    supabase.from('booking_pages').select(COPIED.join(', ')).eq('id', id).eq('business_id', business.id).eq('for_client_link', false).maybeSingle<Record<(typeof COPIED)[number], unknown> & { host_membership_id: string | null; needs_everyone: boolean; guest_picks: boolean; title: string; slug: string; price_cents: number | null; location_type: string; questions: unknown; lengths: unknown; max_per_week: number | null; max_per_month: number | null; cancel_policy: string | null; after_url: string | null; after_links: unknown }>(),
    supabase.from('booking_pages').select('slug').eq('business_id', business.id).returns<{ slug: string }[]>(),
    hostSettings(business.id),
  ])
  if (!page || !slugs) return failed
  // A page set up before a downgrade keeps working, but can't be used to make more like it.
  const host: ChosenHosts = { id: page.host_membership_id, people: page.host_membership_id ? [] : people.get(id) ?? [], everyone: page.needs_everyone, guestPicks: page.guest_picks }
  const limited = await planErrors(workspace, { locationType: page.location_type, active: false, lengths: parseLengths(page.lengths), maxPerWeek: page.max_per_week, maxPerMonth: page.max_per_month, cancelPolicy: page.cancel_policy, afterUrl: page.after_url, afterLinks: parseAfterLinks(page.after_links) }, undefined, host)
  const reason = Object.values(limited.errors)[0]
  if (reason) return { message: reason }

  // A copy stays in the group if the person making it could put it there.
  const [groups, forms] = await Promise.all([groupsOf(business.id), formsOf(business.id)])
  const inGroup = page.group_id && groupsToChoose(groups, { manages: canAssignHosts(membership.role), membershipId: membership.id }).some((g) => g.id === page.group_id)
  const { data: copy, error } = await supabase.from('booking_pages')
    .insert({ ...page, group_id: inGroup ? page.group_id : null, business_id: business.id, title: copyTitle(page.title), slug: copySlug(page.slug, [...slugs, ...groups, ...forms].map((s) => s.slug)), active: false })
    .select('id').single<{ id: string }>()
  if (error || !copy) return error?.code === '42501' ? notAllowed : failed
  const hostsSaved = host.people.length === 0 || (await saveHosts(supabase, copy.id, host.people))
  revalidatePath('/app/booking-pages')
  redirect(`/app/booking-pages/${copy.id}?${hostsSaved ? 'copied=1' : 'hosts=failed'}`)
}

/** Turns an event type off and puts it away. Bookings already made carry on, and guests can still change them. */
export async function archiveBookingPage(id: string): Promise<BookingPageState> {
  return setArchived(id, true)
}

/** Brings an event type back, still turned off, so nobody can book it before its owner is ready. */
export async function restoreBookingPage(id: string): Promise<BookingPageState> {
  return setArchived(id, false)
}

async function setArchived(id: string, archived: boolean): Promise<BookingPageState> {
  const { business } = await requireWorkspace()
  if (!z.uuid().safeParse(id).success) return notAllowed
  const now = new Date().toISOString()
  const supabase = await createClient()
  const change = supabase.from('booking_pages').update({ archived_at: archived ? now : null, active: false, updated_at: now }).eq('id', id).eq('business_id', business.id).eq('for_client_link', false)
  // Restoring from an old tab must not turn off an event type that's already back in use.
  const { data, error } = await (archived ? change : change.not('archived_at', 'is', null)).select('id')
  if (error) return failed
  if (!data?.length) return notAllowed
  revalidatePath('/app/booking-pages')
  redirect(archived ? `/app/booking-pages?archived=${id}` : `/app/booking-pages/${id}?restored=1`)
}

/** Emails a reminder, or one of the event type's own emails (D-158), as it's typed in the form right now, to whoever asks for it and nobody else (D-141). */
export async function sendTestEmail(input: ReminderSample, own?: z.infer<typeof sampleEmailSchema>): Promise<{ ok?: boolean; message: string }> {
  const { user, business } = await requireWorkspace()
  if (!(await workspacePlan(business.id)).limits.reminders) return { message: upgradeMessage('reminders', business.kind === 'personal') }
  const sample = sampleSchema.safeParse(input)
  const typed = own === undefined ? null : sampleEmailSchema.safeParse(own)
  if (!sample.success || typed?.success === false) return { message: 'We couldn’t make a test from this. Check what you’ve typed, then try again.' }
  if (!(await allow('testEmailsPerPerson', user.id))) return { message: 'That’s a lot of tests for one day. You can send more tomorrow.' }
  const look = await senderLook({ business, user })
  const options = { manageUrl: `${siteUrl}/app/booking-pages`, test: true }
  const email = typed ? sampleAutomatic(look, sample.data, typed.data, options) : sampleReminder(look, sample.data, options)
  const delivery = await deliverEmail(user.email, email, { replyTo: user.email })
  return delivery === 'sent' ? { ok: true, message: `Sent to ${user.email}. It can take a minute to arrive.` } : { message: `We couldn’t send it to ${user.email}. Try again in a moment.` }
}
