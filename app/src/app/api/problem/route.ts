import { kindOfPage } from '@/lib/alerts'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { reportFromBrowser } from '@/lib/report'

/**
 * Error pages tell us here when a page crashed in the browser (D-143). Anyone could send anything, so it has small
 * limits of its own, takes only our own pages' word, and never says what happened.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 })
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return done
  const text = await request.text()
  if (text.length > 2000) return done
  try {
    const { message, path } = JSON.parse(text)
    if (typeof message !== 'string' || typeof path !== 'string') return done
    const address = visitorAddress(request.headers)
    if (address && !(await allow('crashesPerAddress', address))) return done
    if (await allow('crashesPerDay', 'all')) await reportFromBrowser(message, kindOfPage(path))
  } catch (error) {
    if (!(error instanceof SyntaxError)) console.error('Hearing about a crash failed', error)
  }
  return done
}
