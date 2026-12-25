import 'server-only'
import { coachOptions, sharedHosts, type CoachOption } from '@/app/app/booking-pages/hosts'
import type { MemberRole } from '@/db/schema'
import { bookingOnBehalf } from '@/lib/booking/on-behalf'
import { createClient } from '@/lib/supabase/server'

export interface BookableType {
  id: string
  title: string
  slug: string
  /** Who takes it, see bookingOnBehalf. */
  choose: CoachOption[]
  host?: string
}

/** Event types someone can book a guest into (D-106): the ones they host, or any of them for an owner or administrator. */
export async function bookableTypes(businessId: string, me: { id: string; role: MemberRole }): Promise<BookableType[]> {
  const supabase = await createClient()
  const [{ data }, shared, people] = await Promise.all([
    supabase.from('booking_pages').select('id, title, slug, host_membership_id, needs_everyone').eq('business_id', businessId).eq('active', true).is('archived_at', null).order('created_at')
      .returns<{ id: string; title: string; slug: string; host_membership_id: string | null; needs_everyone: boolean }[]>(),
    sharedHosts(businessId),
    coachOptions(businessId),
  ])
  return (data ?? []).flatMap((p) => {
    const can = bookingOnBehalf(p, shared.get(p.id) ?? [], people, me)
    return can ? [{ id: p.id, title: p.title, slug: p.slug, ...can }] : []
  })
}
