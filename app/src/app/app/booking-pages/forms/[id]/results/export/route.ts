import { NextResponse, type NextRequest } from 'next/server'
import { formatAnswer } from '@/lib/booking/questions'
import { answersOf } from '@/lib/booking/routing-results'
import { csv } from '@/lib/csv'
import { resultsScope } from '../scope'

/** Everything people answered on a form, as a spreadsheet (D-166). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await resultsScope((await params).id, request.nextUrl.searchParams.get('range'))
  if (!scope) return new NextResponse('There’s nothing here for you.', { status: 404 })
  const { business, form, range, period } = scope
  const rows = await answersOf(form.id, period, 10_000)
  // Questions as they were asked, whether or not they're still on the form.
  const questions = new Map([...form.questions.map((q) => [q.id, q.label] as const), ...rows.flatMap((r) => r.answers.map((a) => [a.questionId, a.label] as const))].reverse())
  const at = new Intl.DateTimeFormat('en-CA', { timeZone: business.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const ids = [...questions.keys()].reverse()
  const table = [
    ['Answered', 'Name', 'Email', ...ids.map((id) => questions.get(id)!), 'Sent to', 'Booked'],
    ...rows.map((r) => [at.format(r.at).replace(',', ''), r.name, r.email, ...ids.map((id) => { const a = r.answers.find((x) => x.questionId === id); return a ? formatAnswer(a.value) : null }), r.place, r.bookingId ? 'Yes' : 'No']),
  ]
  return new NextResponse(`\uFEFF${csv(table)}`, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="answers_${form.slug}_${range}.csv"`, 'cache-control': 'private, no-store' },
  })
}
