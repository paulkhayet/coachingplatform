import 'server-only'
import { coachOptions, sharedHosts, type CoachOption } from '@/app/app/booking-pages/hosts'
import type { MemberRole } from '@/db/schema'
import { bookingOnBehalf } from '@/lib/booking/on-behalf'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { findPublicPage, timesToBook } from '@/lib/booking/server'
import { createClient } from '@/lib/supabase/server'

export interface BookableType {
  id: string
  title: string
  slug: string
  /** Who takes it, see bookingOnBehalf. */
  choose: CoachOption[]
  host?: string
  active: boolean
  /** Several guests can take the same time (D-102). */
  group: boolean
  lengths: number[]
}

/** Event types someone can book a guest into (D-106): the ones they host, or any of them for an owner or administrator. `off` adds the ones nobody can book right now. */
export async function bookableTypes(businessId: string, me: { id: string; role: MemberRole }, { off = false } = {}): Promise<BookableType[]> {
  const supabase = await createClient()
  const all = supabase.from('booking_pages').select('id, title, slug, host_membership_id, needs_everyone, active, places, duration_minutes, lengths').eq('business_id', businessId)
  const [{ data }, shared, people] = await Promise.all([
    (off ? all : all.eq('active', true).is('archived_at', null)).order('created_at')
      .returns<{ id: string; title: string; slug: string; host_membership_id: string | null; needs_everyone: boolean; active: boolean; places: number | null; duration_minutes: number; lengths: unknown }[]>(),
    sharedHosts(businessId),
    coachOptions(businessId),
  ])
  return (data ?? []).flatMap((p) => {
    const can = bookingOnBehalf(p, shared.get(p.id) ?? [], people, me)
    return can ? [{ id: p.id, title: p.title, slug: p.slug, active: p.active, group: p.places !== null, lengths: lengthOptions({ durationMinutes: p.duration_minutes, priceCents: null, lengths: p.lengths }).map((o) => o.minutes), ...can }] : []
  })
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
  return { types, type, lengths, length, host, page, times: page && await timesToBook(page, host), tz: pub?.business.timezone }
}
