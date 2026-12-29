import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import type { Period } from './analytics-view'

export interface Analytics {
  /** Bookings made, counting ones that were cancelled later. Each guest in a group event is one. */
  made: number
  before: number
  cancelled: number
  cancelledByGuests: number
  /** What guests paid and weren't given back. */
  paidCents: number
  /** How long the meetings still on take, counting each meeting once. */
  minutes: number
  /** The middle time between booking and meeting. */
  aheadSeconds: number | null
  days: { day: string; n: number; cancelled: number }[]
  types: { title: string; n: number }[]
  weekdays: { day: number; n: number }[]
  hours: { hour: number; n: number }[]
  /** Everyone who hosts, busiest first. Someone hosting with others counts here for each of them. */
  people: { id: string; name: string; active: boolean; n: number; cancelled: number; minutes: number }[]
}

/**
 * An account's bookings added up (D-145), by when they were made. With `person`, only the ones they host, alone or
 * with others. This doesn't check who's asking: the page does.
 *
 * A booking counts once it has gone through. Requests that were declined, taken back or ran out never did, and
 * neither did ones nobody paid for.
 */
export async function analyticsFor({ businessId, person = null, period, timeZone }: { businessId: string; person?: string | null; period: Period; timeZone: string }): Promise<Analytics> {
  const at = (d: Date) => sql`${d.toISOString()}::timestamptz`
  const [row] = await adminDb().execute<{ result: Analytics }>(sql`
    with counted as materialized (
      select b.id, coalesce(b.session_id, b.id) as meeting, b.host_membership_id, b.booking_page_id, b.title, b.created_at, b.starts_at,
        b.status = 'cancelled' as cancelled, b.cancelled_by, case when b.payment_status in ('paid', 'refund_failed') then coalesce(b.price_cents, 0) else 0 end as paid
      from public.bookings b
      where b.business_id = ${businessId}::uuid and b.created_at >= ${at(period.before.from)} and b.created_at <= ${at(period.to)}
        and b.main_booking_id is null and b.places is null and b.coaching_client_id is null
        and (b.status = 'confirmed' or (b.status = 'cancelled' and b.payment_status <> 'pending' and (not b.needs_approval or b.approved_at is not null)))
        and (${person}::uuid is null or b.host_membership_id = ${person}::uuid
          or exists (select 1 from public.bookings o where o.main_booking_id = coalesce(b.session_id, b.id) and o.host_membership_id = ${person}::uuid))
    ), made as (
      select * from counted where created_at >= ${at(period.from)}
    ), meetings as (
      select m.host_membership_id, m.main_booking_id, extract(epoch from m.ends_at - m.starts_at) / 60 as minutes
      from public.bookings m
      where m.business_id = ${businessId}::uuid and m.created_at >= ${at(period.from)} and m.created_at <= ${at(period.to)}
        and m.status = 'confirmed' and m.session_id is null and m.coaching_client_id is null
    ), hosting as (
      select host_membership_id as host, cancelled from made
      union all
      select o.host_membership_id, made.cancelled from made join public.bookings o on o.main_booking_id = made.meeting
    )
    select jsonb_build_object(
      'made', (select count(*) from made),
      'before', (select count(*) from counted where created_at < ${at(period.before.to)}),
      'cancelled', (select count(*) from made where cancelled),
      'cancelledByGuests', (select count(*) from made where cancelled and cancelled_by = 'guest'),
      'paidCents', (select coalesce(sum(paid), 0) from made),
      'minutes', (select coalesce(sum(minutes), 0) from meetings where case when ${person}::uuid is null then main_booking_id is null else host_membership_id = ${person}::uuid end),
      'aheadSeconds', (select percentile_cont(0.5) within group (order by greatest(0, extract(epoch from starts_at - created_at))) from made),
      'days', (select coalesce(jsonb_agg(d), '[]') from (
        select to_char(created_at at time zone ${timeZone}, 'YYYY-MM-DD') as day, count(*) as n, count(*) filter (where cancelled) as cancelled from made group by 1) d),
      'types', (select coalesce(jsonb_agg(t order by t.n desc, t.title), '[]') from (
        select coalesce(max(p.title), max(made.title)) as title, count(*) as n
        from made left join public.booking_pages p on p.id = made.booking_page_id group by coalesce(made.booking_page_id::text, made.title)) t),
      'weekdays', (select coalesce(jsonb_agg(w), '[]') from (
        select extract(dow from starts_at at time zone ${timeZone})::int as day, count(*) as n from made group by 1) w),
      'hours', (select coalesce(jsonb_agg(h), '[]') from (
        select extract(hour from starts_at at time zone ${timeZone})::int as hour, count(*) as n from made group by 1) h),
      'people', (select coalesce(jsonb_agg(x order by x.n desc, x.name), '[]') from (
        select m.id, coalesce(nullif(p.full_name, ''), p.email, 'Someone who left') as name, m.status = 'active' as active,
          (select count(*) from hosting where host = m.id) as n, (select count(*) from hosting where host = m.id and cancelled) as cancelled,
          (select coalesce(sum(minutes), 0) from meetings where host_membership_id = m.id) as minutes
        from public.memberships m left join public.profiles p on p.id = m.user_id
        where m.business_id = ${businessId}::uuid and ((m.status = 'active' and m.coaches) or exists (select 1 from hosting where host = m.id))) x)
    ) as result`)
  return row.result
}
