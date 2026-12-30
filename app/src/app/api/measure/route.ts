import { MEASURE_FRAME, MEASURE_POLICY } from '@/lib/booking/measure-frame'

/** The sealed frame a host's Google Analytics runs in (D-164). The same for everyone: the page around it says whose it is. */
export function GET() {
  return new Response(MEASURE_FRAME, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': MEASURE_POLICY, 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' } })
}
