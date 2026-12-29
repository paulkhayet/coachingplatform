import { NextResponse, type NextRequest } from 'next/server'
import { analyticsFor } from '@/lib/booking/analytics'
import { dailyRows } from '@/lib/booking/analytics-view'
import { csv } from '@/lib/csv'
import { analyticsScope } from '../scope'

/** What Analytics is showing, day by day, as a spreadsheet (D-146). */
export async function GET(request: NextRequest) {
  const { business, allowed } = await analyticsScope(Object.fromEntries(request.nextUrl.searchParams))
  if (!allowed) return new NextResponse('Analytics isn’t part of this account’s plan.', { status: 403 })
  const { period, timeZone } = allowed.search
  const { days, visitDays } = await analyticsFor(allowed.search)
  // The mark at the start tells Excel the file is UTF-8.
  return new NextResponse(`\uFEFF${csv(dailyRows(period, timeZone, days, visitDays))}`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="analytics_${business.slug}_${allowed.range}.csv"`,
      'cache-control': 'private, no-store',
    },
  })
}
