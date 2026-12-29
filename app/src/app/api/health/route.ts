import { troubles } from '@/lib/health'

export const dynamic = 'force-dynamic'

/** For a service that watches the site (D-143): 200 while it works, 503 with what's wrong when it doesn't. */
export async function GET() {
  const wrong = await troubles()
  return Response.json({ ok: !wrong.length, ...(wrong.length ? { wrong } : {}) }, { status: wrong.length ? 503 : 200, headers: { 'cache-control': 'no-store' } })
}
