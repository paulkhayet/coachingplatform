import 'server-only'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { contactRequests } from '@/db/schema'
import { wentThrough } from '@/lib/booking/analytics'
import type { Period } from '@/lib/booking/analytics-view'
import { stripeLivemode } from '@/lib/stripe/server'
import { notCustomers } from './access'
import type { Progress } from './view'

// How schedulefa.st is doing (D-147): totals, and who has signed up. Nothing here reads who a guest is or what a booking
// is about. None of this checks who's asking: the page and its actions do, with requireCompany.
//
// Accounts that were deleted take their history with them, so they aren't in any of it. Stripe has every payment.

export interface Company {
  /** People who made an account themselves. Joining someone's team by invitation isn't signing up. */
  signUps: { n: number; before: number; days: Day[] }
  /** How far the people who signed up in this time have got by now. */
  steps: { confirmed: number; setUp: number; calendar: number; opened: number; booked: number; paid: number }
  /** People who opened our home or sign-up page. `signedUp` is how many we could match to an account. */
  visitors: { n: number; before: number; openedSignUp: number; signedUp: number; days: Day[] }
  sources: { source: string | null; n: number; signedUp: number }[]
  /** Bookings made with a guest, on anyone's page. `accounts` is how many accounts had one. */
  bookings: { n: number; before: number; accounts: number; accountsBefore: number; days: Day[] }
  sales: {
    /** What was paid in this time and hasn't been given back. */
    cents: number; before: number; days: { day: string; cents: number }[]
    pro: { n: number; cents: number }; team: { n: number; seats: number; cents: number }; refunded: { n: number; cents: number }
    ever: { cents: number; accounts: number }
  }
  /** As things are now, whenever it began. */
  now: { accounts: number; teams: number; pro: number; team: number; given: number; calendars: number; zoom: number; payments: number }
}
type Day = { day: string; n: number }

const isCustomer = (email: ReturnType<typeof sql>) => sql`lower(${email}) <> all(string_to_array(${notCustomers().join(',')}, ','))`
const moment = (d: Date) => sql`${d.toISOString()}::timestamptz`

/** The people and accounts that count, and everything the numbers are made from. */
const everyone = () => sql`
  people as materialized (
    -- What's left of someone who deleted their account (D-135) has no address.
    select u.id, u.email, u.email_confirmed_at is not null as confirmed, nullif(p.full_name, '') as name, p.created_at as at
    from auth.users u join public.profiles p on p.id = u.id
    where u.email is not null and ${isCustomer(sql`u.email`)}
      and (exists (select 1 from public.businesses b where b.created_by = u.id) or not exists (select 1 from public.memberships m where m.user_id = u.id))
  ), accounts as materialized (
    select b.id, b.kind, b.name, b.slug, b.created_by, b.created_at from public.businesses b left join auth.users u on u.id = b.created_by
    where u.email is null or ${isCustomer(sql`u.email`)}
  ), booked as materialized (
    select b.business_id, b.created_at, b.added_by is null as by_guest from public.bookings b join accounts a on a.id = b.business_id
    where b.main_booking_id is null and b.places is null and b.coaching_client_id is null and ${wentThrough}
      -- Someone trying out their own page isn't a guest.
      and not exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id where m.business_id = b.business_id and lower(u.email) = lower(b.guest_email))
  ), bought as materialized (
    select l.* from public.licenses l join accounts a on a.id = l.business_id where l.source = 'stripe' and l.livemode = ${stripeLivemode}
  ), given as materialized (
    select l.business_id, l.product from public.licenses l join accounts a on a.id = l.business_id where l.source = 'complimentary' and l.status = 'active'
    union select s.business_id, 'given' from public.workspace_subscriptions s join accounts a on a.id = s.business_id where s.source = 'complimentary'
  ), progress as materialized (
    select p.*, exists (select 1 from accounts a where a.created_by = p.id) as set_up,
      exists (select 1 from public.calendar_accounts c where c.user_id = p.id) as calendar,
      exists (select 1 from accounts a join public.page_visits v on v.business_id = a.id where a.created_by = p.id) as opened,
      exists (select 1 from accounts a join booked k on k.business_id = a.id where a.created_by = p.id and k.by_guest) as booked,
      exists (select 1 from accounts a join bought l on l.business_id = a.id where a.created_by = p.id and l.status = 'active') as paid
    from people p
  )`

export async function companyNumbers(period: Period, timeZone: string): Promise<Company> {
  const { from, to, before } = period
  const day = (column: string) => sql`to_char(${sql.raw(column)} at time zone ${timeZone}, 'YYYY-MM-DD')`
  const during = (column: string) => sql`${sql.raw(column)} >= ${moment(from)} and ${sql.raw(column)} <= ${moment(to)}`
  const earlier = (column: string) => sql`${sql.raw(column)} >= ${moment(before.from)} and ${sql.raw(column)} < ${moment(before.to)}`
  const [row] = await adminDb().execute<{ result: Company }>(sql`
    with ${everyone()}, joined as (
      select * from progress where ${during('at')}
    ), seen as materialized (
      select v.*, exists (select 1 from people p where p.id = v.user_id) as signed_up from public.site_visits v where v.created_at >= ${moment(before.from)} and v.created_at <= ${moment(to)}
    ), sold as (
      select * from bought where ${during('created_at')}
    )
    select jsonb_build_object(
      'signUps', jsonb_build_object('n', (select count(*) from joined), 'before', (select count(*) from people where ${earlier('at')}),
        'days', (select coalesce(jsonb_agg(d), '[]') from (select ${day('at')} as day, count(*) as n from joined group by 1) d)),
      'steps', (select jsonb_build_object('confirmed', count(*) filter (where confirmed), 'setUp', count(*) filter (where set_up), 'calendar', count(*) filter (where calendar),
        'opened', count(*) filter (where opened), 'booked', count(*) filter (where booked), 'paid', count(*) filter (where paid)) from joined),
      'visitors', (select jsonb_build_object('n', count(*), 'before', (select count(*) from seen where ${earlier('created_at')}),
        'openedSignUp', count(*) filter (where opened_sign_up), 'signedUp', count(*) filter (where signed_up),
        'days', (select coalesce(jsonb_agg(d), '[]') from (select ${day('created_at')} as day, count(*) as n from seen where ${during('created_at')} group by 1) d))
        from seen where ${during('created_at')}),
      'sources', (select coalesce(jsonb_agg(s order by s.n desc, s.source nulls last), '[]') from (
        select source, count(*) as n, count(*) filter (where signed_up) as "signedUp" from seen where ${during('created_at')} group by source) s),
      'bookings', (select jsonb_build_object('n', count(*), 'accounts', count(distinct business_id),
        'before', (select count(*) from booked where ${earlier('created_at')}), 'accountsBefore', (select count(distinct business_id) from booked where ${earlier('created_at')}),
        'days', (select coalesce(jsonb_agg(d), '[]') from (select ${day('created_at')} as day, count(*) as n from booked where ${during('created_at')} group by 1) d))
        from booked where ${during('created_at')}),
      'sales', (select jsonb_build_object('cents', coalesce(sum(amount_cents) filter (where status = 'active'), 0),
        'before', (select coalesce(sum(amount_cents), 0) from bought where status = 'active' and ${earlier('created_at')}),
        'days', (select coalesce(jsonb_agg(d), '[]') from (select ${day('created_at')} as day, sum(amount_cents) as cents from sold where status = 'active' group by 1) d),
        'pro', jsonb_build_object('n', count(*) filter (where status = 'active' and product = 'pro'), 'cents', coalesce(sum(amount_cents) filter (where status = 'active' and product = 'pro'), 0)),
        'team', jsonb_build_object('n', count(*) filter (where status = 'active' and product = 'team'), 'seats', coalesce(sum(seats) filter (where status = 'active' and product = 'team'), 0), 'cents', coalesce(sum(amount_cents) filter (where status = 'active' and product = 'team'), 0)),
        'refunded', jsonb_build_object('n', count(*) filter (where status = 'refunded'), 'cents', coalesce(sum(amount_cents) filter (where status = 'refunded'), 0)),
        'ever', (select jsonb_build_object('cents', coalesce(sum(amount_cents), 0), 'accounts', count(distinct business_id)) from bought where status = 'active'))
        from sold),
      'now', (select jsonb_build_object('accounts', count(*), 'teams', count(*) filter (where kind = 'business'),
        'pro', count(*) filter (where kind = 'personal' and exists (select 1 from bought l where l.business_id = accounts.id and l.status = 'active')),
        'team', count(*) filter (where kind = 'business' and exists (select 1 from bought l where l.business_id = accounts.id and l.status = 'active')),
        'given', count(*) filter (where exists (select 1 from given g where g.business_id = accounts.id) and not exists (select 1 from bought l where l.business_id = accounts.id and l.status = 'active')),
        'calendars', (select count(distinct p.id) from people p join public.calendar_accounts c on c.user_id = p.id),
        'zoom', (select count(*) from people p join public.zoom_connections c on c.user_id = p.id),
        'payments', (select count(*) from accounts a join public.stripe_accounts s on s.business_id = a.id where s.livemode = ${stripeLivemode} and s.charges_enabled and s.disconnected_at is null))
        from accounts)
    ) as result`)
  return row.result
}

export interface NewAccount {
  id: string
  name: string | null
  email: string
  joined: string
  source: string | null
  /** Their own page, or the team they made if that's all they have. */
  account: { name: string; slug: string } | null
  plan: 'Free' | 'Pro' | 'Team'
  paid: boolean
  progress: Progress
  bookings: number
}

/** The newest people to sign up, how far they've got, and how many there are in all. */
export async function newestAccounts(most: number): Promise<{ total: number; people: NewAccount[] }> {
  const [row] = await adminDb().execute<{ result: { total: number; people: NewAccount[] } }>(sql`
    with ${everyone()}
    select jsonb_build_object('total', (select count(*) from people), 'people', (select coalesce(jsonb_agg(x order by x.joined desc, x.id), '[]') from (
      select p.id, p.name, p.email, p.at as joined, p.paid,
        (select v.source from public.site_visits v where v.user_id = p.id limit 1) as source,
        (select jsonb_build_object('name', a.name, 'slug', a.slug) from accounts a where a.created_by = p.id order by a.kind = 'personal' desc, a.created_at limit 1) as account,
        case when exists (select 1 from accounts a where a.created_by = p.id and a.kind = 'business' and (exists (select 1 from bought l where l.business_id = a.id and l.status = 'active') or exists (select 1 from given g where g.business_id = a.id))) then 'Team'
          when exists (select 1 from accounts a where a.created_by = p.id and (exists (select 1 from bought l where l.business_id = a.id and l.status = 'active') or exists (select 1 from given g where g.business_id = a.id))) then 'Pro' else 'Free' end as plan,
        jsonb_build_object('confirmed', p.confirmed, 'setUp', p.set_up, 'calendar', p.calendar, 'opened', p.opened, 'booked', p.booked) as progress,
        (select count(*) from accounts a join booked k on k.business_id = a.id where a.created_by = p.id) as bookings
      from progress p order by p.at desc, p.id limit ${most}) x)) as result`)
  return row.result
}

export interface Attention {
  emails: { n: number; since: string | null }
  /** Hosts whose bookings may be missing from a calendar, or have no meeting link, until they connect it again. */
  connections: { name: string; what: 'Google Calendar' | 'Outlook' | 'Zoom' }[]
  /** Meetings still to come that didn't reach a calendar or have no link. */
  bookings: { n: number; accounts: number }
  messages: { total: number; newest: { id: string; name: string; email: string; organization: string; teamSize: string; message: string | null; at: string }[] }
}

/** What's going wrong for customers right now, and who's waiting for an answer from us. */
export async function needsAttention(now = new Date()): Promise<Attention> {
  const broken = (table: string, what: string, only = sql`true`) => sql`select coalesce(p.name, p.email) as name, ${what}::text as what from ${sql.raw(`public.${table}`)} c
    join (select u.id, u.email, nullif(f.full_name, '') as name from auth.users u join public.profiles f on f.id = u.id where ${isCustomer(sql`u.email`)}) p on p.id = c.user_id where c.status = 'needs_reconnect' and ${only}`
  const [row] = await adminDb().execute<{ result: Attention }>(sql`
    select jsonb_build_object(
      'emails', (select jsonb_build_object('n', count(*), 'since', min(created_at)) from public.unsent_emails),
      'connections', (select coalesce(jsonb_agg(c order by c.name, c.what), '[]') from (${broken('calendar_accounts', 'Google Calendar', sql`c.provider = 'google'`)} union all ${broken('calendar_accounts', 'Outlook', sql`c.provider = 'microsoft'`)} union all ${broken('zoom_connections', 'Zoom')}) c),
      'bookings', (select jsonb_build_object('n', count(*), 'accounts', count(distinct b.business_id)) from public.bookings b
        where b.status = 'confirmed' and b.starts_at > ${moment(now)} and b.session_id is null and b.coaching_client_id is null and (b.calendar_sync_error is not null or b.meeting_error is not null)),
      'messages', jsonb_build_object('total', (select count(*) from public.contact_requests where answered_at is null),
        'newest', (select coalesce(jsonb_agg(m order by m.at desc), '[]') from (
          select id, name, email, organization, team_size as "teamSize", message, created_at as at from public.contact_requests where answered_at is null order by created_at desc limit 5) m))
    ) as result`)
  return row.result
}

/** Takes a message off the list. */
export const markAnswered = (id: string, now = new Date()) =>
  adminDb().update(contactRequests).set({ answeredAt: now }).where(and(eq(contactRequests.id, id), isNull(contactRequests.answeredAt)))
