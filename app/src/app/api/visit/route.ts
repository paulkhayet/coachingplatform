import { findPublicForm } from '@/lib/booking/routing-forms'
import { countFormStart, countVisit, visitedPage } from '@/lib/booking/visits'
import { countSiteVisit } from '@/lib/company/visits'
import { report } from '@/lib/report'
import { visitorId } from '@/lib/workspace'

/**
 * Booking pages tell us here when someone opens them or chooses a time (D-146), and so do our own pages (D-147). Anyone could send anything, so it takes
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
  if (said.site === true) {
    try {
      // Anyone signed in has an account already.
      if (!(await visitorId())) await countSiteVisit({ source, signUp: said.signUp === true }, request.headers)
    } catch (error) {
      report('Counting a visit to our own site failed', error)
    }
    return done
  }
  if (typeof business !== 'string' || (page !== null && typeof page !== 'string')) return done
  try {
    if (said.form === true) {
      // Someone began answering a routing form (D-166).
      const found = page !== null && await findPublicForm(business, page)
      if (found) await countFormStart({ businessId: found.business.id, formId: found.form.id }, { headers: request.headers, userId: await visitorId() })
      return done
    }
    const where = await visitedPage(business, page)
    if (where) await countVisit({ ...where, source, choseTime: choseTime === true }, { headers: request.headers, userId: await visitorId() })
  } catch (error) {
    report('Counting a visit failed', error)
  }
  return done
}
