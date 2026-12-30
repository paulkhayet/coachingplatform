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
  /** Meetings that have happened and ones still to come, out of the bookings that weren't cancelled. */
  completed: number
  upcoming: number
  /** Bookings moved to another time at least once, since D-146. */
  moved: number
  /** People who opened a booking page (D-146). Someone who's back another day counts again. `booked` is how many of them booked. */
  visitors: { n: number; before: number; chose: number; booked: number }
  visitDays: { day: string; n: number; chose: number; booked: number }[]
  sources: { source: string | null; n: number; booked: number }[]
  days: { day: string; n: number; cancelled: number }[]
  /** Event types that were booked or looked at, most booked first. */
  types: { title: string; n: number; visitors: number; booked: number }[]
  lengths: { minutes: number; n: number }[]
  weekdays: { day: number; n: number }[]
  hours: { hour: number; n: number }[]
  /** Everyone who hosts, busiest first. Someone hosting with others counts here for each of them. */
  people: { id: string; name: string; active: boolean; n: number; cancelled: number; minutes: number }[]
}

/** A booking (`b`) that has gone through, whether or not it was cancelled later. */
export const wentThrough = sql`(b.status = 'confirmed' or (b.status = 'cancelled' and b.payment_status <> 'pending' and (not b.needs_approval or b.approved_at is not null)))`

/**
 * An account's bookings added up (D-145), by when they were made. With `person`, only the ones they host, alone or
 * with others. With `type`, only that event type, and with
 * `group`, only the ones in that group (D-152). This doesn't check who's asking: analyticsScope does.
 *
 * A booking counts once it has gone through. Requests that were declined, taken back or ran out never did, and
 * neither did ones nobody paid for. The same goes for which visitors booked.
 *
 * Visits belong to an event type, not to a person. With `person`, they're the ones to event types that person hosts,
 * whoever ends up hosting the meeting.
 */
export async function analyticsFor({ businessId, person = null, type = null, group = null, period, timeZone }: { businessId: string; person?: string | null; type?: string | null; group?: string | null; period: Period; timeZone: string }): Promise<Analytics> {
  const at = (d: Date) => sql`${d.toISOString()}::timestamptz`
  const inGroup = sql`select g.id from public.booking_pages g where g.business_id = ${businessId}::uuid and g.group_id = ${group}::uuid`
  const [row] = await adminDb().execute<{ result: Analytics }>(sql`
    with counted as materialized (
      select b.id, coalesce(b.session_id, b.id) as meeting, b.host_membership_id, b.booking_page_id, b.title, b.created_at, b.starts_at, b.ends_at, b.moves,
        b.status = 'cancelled' as cancelled, b.cancelled_by, case when b.payment_status in ('paid', 'refund_failed') then coalesce(b.price_cents, 0) else 0 end as paid
      from public.bookings b
      where b.business_id = ${businessId}::uuid and b.created_at >= ${at(period.before.from)} and b.created_at <= ${at(period.to)}
        and b.main_booking_id is null and b.places is null and b.coaching_client_id is null
        and ${wentThrough}
        and (${type}::uuid is null or b.booking_page_id = ${type}::uuid)
        and (${group}::uuid is null or b.booking_page_id in (${inGroup}))
        and (${person}::uuid is null or b.host_membership_id = ${person}::uuid
          or exists (select 1 from public.bookings o where o.main_booking_id = coalesce(b.session_id, b.id) and o.host_membership_id = ${person}::uuid))
    ), made as (
      select * from counted where created_at >= ${at(period.from)}
    ), meetings as (
      select m.host_membership_id, m.main_booking_id, extract(epoch from m.ends_at - m.starts_at) / 60 as minutes
      from public.bookings m
      where m.business_id = ${businessId}::uuid and m.created_at >= ${at(period.from)} and m.created_at <= ${at(period.to)}
        and m.status = 'confirmed' and m.session_id is null and m.coaching_client_id is null
        and (${type}::uuid is null or m.booking_page_id = ${type}::uuid)
        and (${group}::uuid is null or m.booking_page_id in (${inGroup}))
    ), hosting as (
      select host_membership_id as host, cancelled from made
      union all
      select o.host_membership_id, made.cancelled from made join public.bookings o on o.main_booking_id = made.meeting
    ), visits as materialized (
      select v.visitor, v.booking_page_id, v.source, v.chose_time, v.created_at, b.id is not null as booked
      from public.page_visits v left join public.bookings b on b.id = v.booking_id and ${wentThrough}
      where v.business_id = ${businessId}::uuid and v.created_at >= ${at(period.before.from)} and v.created_at <= ${at(period.to)}
        and (${type}::uuid is null or v.booking_page_id = ${type}::uuid)
        and (${group}::uuid is null or v.group_id = ${group}::uuid or v.booking_page_id in (${inGroup}))
        and (${person}::uuid is null or v.booking_page_id in (
          select p.id from public.booking_pages p where p.business_id = ${businessId}::uuid and p.host_membership_id = ${person}::uuid
          union all select h.booking_page_id from public.booking_page_hosts h where h.membership_id = ${person}::uuid))
    ), seen as (
      select * from visits where created_at >= ${at(period.from)}
    ), visitors as (
      select visitor, min(created_at) as at, bool_or(chose_time) as chose, bool_or(booked) as booked, (array_agg(source order by created_at) filter (where source is not null))[1] as source
      from seen group by visitor
    )
    select jsonb_build_object(
      'made', (select count(*) from made),
      'before', (select count(*) from counted where created_at < ${at(period.before.to)}),
      'cancelled', (select count(*) from made where cancelled),
      'cancelledByGuests', (select count(*) from made where cancelled and cancelled_by = 'guest'),
      'paidCents', (select coalesce(sum(paid), 0) from made),
      'minutes', (select coalesce(sum(minutes), 0) from meetings where case when ${person}::uuid is null then main_booking_id is null else host_membership_id = ${person}::uuid end),
      'aheadSeconds', (select percentile_cont(0.5) within group (order by greatest(0, extract(epoch from starts_at - created_at))) from made),
      'completed', (select count(*) from made where not cancelled and ends_at <= ${at(period.to)}),
      'upcoming', (select count(*) from made where not cancelled and ends_at > ${at(period.to)}),
      'moved', (select count(*) from made where moves > 0),
      'visitors', (select jsonb_build_object('n', count(*), 'before', (select count(distinct visitor) from visits where created_at < ${at(period.before.to)}),
        'chose', count(*) filter (where chose), 'booked', count(*) filter (where booked)) from visitors),
      'visitDays', (select coalesce(jsonb_agg(d), '[]') from (
        select to_char(at at time zone ${timeZone}, 'YYYY-MM-DD') as day, count(*) as n, count(*) filter (where chose) as chose, count(*) filter (where booked) as booked from visitors group by 1) d),
      'sources', (select coalesce(jsonb_agg(s order by s.n desc, s.source nulls last), '[]') from (
        select source, count(*) as n, count(*) filter (where booked) as booked from visitors group by source) s),
      'lengths', (select coalesce(jsonb_agg(l order by l.n desc, l.minutes), '[]') from (
        select round(extract(epoch from ends_at - starts_at) / 60)::int as minutes, count(*) as n from made group by 1) l),
      'days', (select coalesce(jsonb_agg(d), '[]') from (
        select to_char(created_at at time zone ${timeZone}, 'YYYY-MM-DD') as day, count(*) as n, count(*) filter (where cancelled) as cancelled from made group by 1) d),
      'types', (select coalesce(jsonb_agg(t order by t.n desc, t.visitors desc, t.title), '[]') from (
        select coalesce(p.title, m.title) as title, coalesce(m.n, 0) as n, coalesce(v.n, 0) as visitors, coalesce(v.booked, 0) as booked
        from (select coalesce(booking_page_id::text, title) as key, max(title) as title, count(*) as n from made group by 1) m
        full join (select booking_page_id::text as key, count(distinct visitor) as n, count(distinct visitor) filter (where booked) as booked from seen where booking_page_id is not null group by 1) v on v.key = m.key
        left join public.booking_pages p on p.id::text = coalesce(m.key, v.key)) t),
      'weekdays', (select coalesce(jsonb_agg(w), '[]') from (
        select extract(dow from starts_at at time zone ${timeZone})::int as day, count(*) as n from made group by 1) w),
      'hours', (select coalesce(jsonb_agg(h), '[]') from (
        select extract(hour from starts_at at time zone ${timeZone})::int as hour, count(*) as n from made group by 1) h),
      'people', (select coalesce(jsonb_agg(x order by x.n desc, x.name), '[]') from (
        select m.id, coalesce(nullif(p.full_name, ''), p.email, 'Someone who left') as name, m.status = 'active' as active,
          (select count(*) from hosting where host = m.id) as n, (select count(*) from hosting where host = m.id and cancelled) as cancelled,
          (select coalesce(sum(minutes), 0) from meetings where host_membership_id = m.id) as minutes
        from public.memberships m left join public.profiles p on p.id = m.user_id
        where m.business_id = ${businessId}::uuid and ((m.status = 'active' and m.coaches and (${group}::uuid is null or exists (select 1 from public.team_group_members gm where gm.group_id = ${group}::uuid and gm.membership_id = m.id))) or exists (select 1 from hosting where host = m.id))) x)
    ) as result`)
  return row.result
}
