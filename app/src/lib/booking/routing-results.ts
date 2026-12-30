import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import type { BookingAnswer } from '@/db/schema'
import { wentThrough } from './analytics'
import { parseQuestions } from './questions'
import type { RoutingForm } from './routing-forms'

// What a routing form has done (D-166). Whoever calls this has checked that it's their form.

/** Where someone was sent, as it's called today. */
type Place = { kind: 'page' | 'message' | 'url'; page: string | null; host: string | null }

export const placeName = ({ kind, page, host }: Place) => (kind === 'message' ? 'A message' : kind === 'url' ? 'A web page' : page ? `${page}${host ? ` with ${host}` : ''}` : 'An event type that’s gone')

export interface Went { place: string; /** Somewhere to book, not a message or a web page. */ bookable: boolean; n: number; booked: number }

export interface Results {
  started: number
  finished: number
  booked: number
  /** By rule, in order, with everyone else last. */
  rules: { rule: number | null; went: Went[]; n: number; booked: number }[]
  /** Each question with choices, and where each choice sent people. */
  questions: { id: string; label: string; answers: { value: string; n: number; booked: number; went: Went[] }[] }[]
}

/** Adds rows up by where they went, the most first. */
function wentTo(rows: (Place & { n: number; booked: number })[]): Went[] {
  const by = new Map<string, Went>()
  for (const r of rows) {
    const place = placeName(r)
    const key = `${r.kind} ${place}`
    const had = by.get(key) ?? { n: 0, booked: 0 }
    by.set(key, { place, bookable: r.kind === 'page', n: had.n + r.n, booked: had.booked + r.booked })
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.place.localeCompare(b.place))
}
const total = (rows: { n: number; booked: number }[]) => ({ n: rows.reduce((sum, r) => sum + r.n, 0), booked: rows.reduce((sum, r) => sum + r.booked, 0) })

const joined = sql`from public.routing_responses r
  left join public.booking_pages p on p.id = r.booking_page_id
  left join public.memberships m on m.id = r.host_membership_id left join public.profiles h on h.id = m.user_id
  left join public.bookings b on b.id = r.booking_id`

export async function resultsOf(form: RoutingForm, { from, to }: { from: Date; to: Date }): Promise<Results> {
  const db = adminDb()
  const [start, end] = [from.toISOString(), to.toISOString()]
  const questions = parseQuestions(form.questions).filter((q) => q.options.length)
  // People, so whoever fills it in twice in a day counts once.
  const counted = sql`r.form_id = ${form.id}::uuid and r.start_id is not null and r.created_at >= ${start}::timestamptz and r.created_at <= ${end}::timestamptz`
  const [[sums], byRule, byAnswer] = await Promise.all([
    db.execute<{ started: number; finished: number; booked: number }>(sql`
      select count(*)::int as started, count(*) filter (where s.finished)::int as finished, count(*) filter (where s.booked)::int as booked
      from (select st.id, count(r.id) > 0 as finished, coalesce(bool_or(${wentThrough}), false) as booked
        from public.routing_starts st left join public.routing_responses r on r.start_id = st.id left join public.bookings b on b.id = r.booking_id
        where st.form_id = ${form.id}::uuid and st.created_at >= ${start}::timestamptz and st.created_at <= ${end}::timestamptz group by st.id) s`),
    db.execute<Place & { rule: string | null; n: number; booked: number }>(sql`
      select r.rule_id as rule, r.kind, p.title as page, h.full_name as host, count(*)::int as n, count(*) filter (where b.id is not null and ${wentThrough})::int as booked
      ${joined} where ${counted} group by 1, 2, 3, 4`),
    questions.length ? db.execute<Place & { question: string; value: string; n: number; booked: number }>(sql`
      select a->>'questionId' as question, v as value, r.kind, p.title as page, h.full_name as host, count(*)::int as n, count(*) filter (where b.id is not null and ${wentThrough})::int as booked
      ${joined} cross join jsonb_array_elements(r.answers) a
        cross join jsonb_array_elements_text(case when jsonb_typeof(a->'value') = 'array' then a->'value' else jsonb_build_array(a->'value') end) v
      where ${counted} and a->>'questionId' in (${sql.join(questions.map((q) => sql`${q.id}`), sql`, `)}) group by 1, 2, 3, 4, 5`) : [],
  ])
  // A rule that's been removed sent them somewhere all the same.
  const known = new Set(form.rules.map((r) => r.id))
  const rules = [...form.rules.map((r, i) => ({ rule: i + 1, rows: byRule.filter((x) => x.rule === r.id) })), { rule: null, rows: byRule.filter((x) => !x.rule || !known.has(x.rule)) }]
  return {
    ...sums,
    rules: rules.map(({ rule, rows }) => ({ rule, went: wentTo(rows), ...total(rows) })),
    questions: questions.map((q) => {
      const rows = byAnswer.filter((x) => x.question === q.id)
      // Choices as they are now, then ones that have since been reworded or removed.
      const values = [...new Set([...q.options, ...rows.map((r) => r.value)])]
      return { id: q.id, label: q.label, answers: values.map((value) => { const its = rows.filter((r) => r.value === value); return { value, ...total(its), went: wentTo(its) } }) }
    }),
  }
}

export interface Answered {
  id: string
  name: string | null
  email: string | null
  answers: BookingAnswer[]
  place: string
  bookable: boolean
  at: Date
  bookingId: string | null
}

/** What people answered, the newest first, and what they booked. The team's own tries are here too. */
export async function answersOf(formId: string, { from, to }: { from: Date; to: Date }, limit: number): Promise<Answered[]> {
  const rows = await adminDb().execute<Place & { id: string; guest_name: string | null; guest_email: string | null; answers: BookingAnswer[]; created_at: string; booking: string | null }>(sql`
    select r.id, r.guest_name, r.guest_email, r.answers, r.kind, p.title as page, h.full_name as host, r.created_at, case when b.id is not null and ${wentThrough} then b.id end as booking
    ${joined} where r.form_id = ${formId}::uuid and r.created_at >= ${from.toISOString()}::timestamptz and r.created_at <= ${to.toISOString()}::timestamptz
    order by r.created_at desc, r.id limit ${limit}`)
  return rows.map((r) => ({ id: r.id, name: r.guest_name, email: r.guest_email, answers: r.answers, place: placeName(r), bookable: r.kind === 'page', at: new Date(r.created_at), bookingId: r.booking }))
}
