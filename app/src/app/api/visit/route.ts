import { countVisit, visitedPage } from '@/lib/booking/visits'
import { report } from '@/lib/report'
import { visitorId } from '@/lib/workspace'

/**
 * Booking pages tell us here when someone opens them or chooses a time (D-146). Anyone could send anything, so it takes
 * only our own pages' word, has a limit for each address, and never says whether it counted.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 })
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return done
  const text = await request.text()
  if (text.length > 500) return done
  let said: Record<string, unknown>
  try {
    said = { ...JSON.parse(text) }
  } catch {
    return done
  }
  const { business, page, choseTime, source } = said
  if (typeof business !== 'string' || (page !== null && typeof page !== 'string')) return done
  try {
    const where = await visitedPage(business, page)
    if (where) await countVisit({ ...where, source, choseTime: choseTime === true }, { headers: request.headers, userId: await visitorId() })
  } catch (error) {
    report('Counting a visit failed', error)
  }
  return done
}
