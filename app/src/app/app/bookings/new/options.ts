import 'server-only'
import { coachOptions, sharedHosts, type CoachOption } from '@/app/app/booking-pages/hosts'
import type { MemberRole } from '@/db/schema'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { mayCall } from '@/lib/booking/hosting'
import { bookingOnBehalf } from '@/lib/booking/on-behalf'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { findPublicPage, timesToBook } from '@/lib/booking/server'
import { createClient } from '@/lib/supabase/server'

export interface BookableType {
  id: string
  title: string
  /** Its name, and whose it is when several have the same one, like copies of a template. */
  label: string
  slug: string
  /** Who takes it, see bookingOnBehalf. */
  choose: CoachOption[]
  host?: string
}

/** Event types someone can book a guest into (D-106): the ones they host, or any of them for an owner or administrator. */
export async function bookableTypes(businessId: string, me: { id: string; role: MemberRole }): Promise<BookableType[]> {
  const supabase = await createClient()
  const [{ data }, shared, people] = await Promise.all([
    supabase.from('booking_pages').select('id, title, slug, host_membership_id, needs_everyone').eq('business_id', businessId).eq('active', true).eq('for_client_link', false).is('archived_at', null).order('created_at')
      .returns<{ id: string; title: string; slug: string; host_membership_id: string | null; needs_everyone: boolean }[]>(),
    sharedHosts(businessId),
    coachOptions(businessId),
  ])
  const found = (data ?? []).flatMap((p) => {
    const can = bookingOnBehalf(p, shared.get(p.id) ?? [], people, me)
    return can ? [{ id: p.id, title: p.title, slug: p.slug, whose: people.find((c) => c.id === p.host_membership_id)?.name, ...can }] : []
  })
  return found.map(({ whose, ...t }) => ({ ...t, label: whose && found.some((o) => o.id !== t.id && o.title === t.title) ? `${t.title} (${whose})` : t.title }))
}

export interface Wanted {
  type?: string
  minutes?: number
  host?: string
}

/** The free times for what they've chosen so far. Anything that isn't on offer falls back to what is. */
export async function bookingChoices(business: { id: string; slug: string }, me: { id: string; role: MemberRole }, wanted: Wanted, { startWithFirst = false } = {}) {
  const types = await bookableTypes(business.id, me)
  const type = types.find((t) => t.id === wanted.type) ?? (startWithFirst || types.length === 1 ? types[0] : undefined)
  const pub = type ? await findPublicPage(business.slug, type.slug) : null
  const lengths = pub ? lengthOptions(pub.page) : []
  const length = lengths.find((o) => o.minutes === wanted.minutes) ?? lengths[0]
  const host = type?.host ?? type?.choose.find((p) => p.id === wanted.host)?.id
  const page = pub && pageForLength(pub.page, length)
  const askPhone = pub !== null && mayCall(pub.page, pub.hosts.filter((h) => !host || h.id === host))
  // Reads each calendar once: what it said is kept for a minute.
  const { limits, personal } = await workspacePlan(business.id)
  const [times, any] = page ? await Promise.all([timesToBook(page, host), limits.anyHours ? timesToBook(page, host, undefined, true) : null]) : []
  const usual = new Set(times?.starts.map(Number))
  return {
    types, type, lengths, length, host, page, askPhone, times, tz: pub?.business.timezone,
    /** Free times outside the usual hours (D-163), or the plan that adds them. */
    others: limits.anyHours ? any?.starts.filter((s) => !usual.has(s.getTime())) ?? [] : personal ? PRO.name : TEAM.name,
  }
}
