import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'
import { isSupabaseConfigured } from '@/lib/env'

export async function proxy(request: NextRequest) {
  if (!isSupabaseConfigured) return NextResponse.next()
  return updateSession(request)
}

export const config = {
  // api/stripe, api/zoom/webhook: webhooks carry no session, so skip the session refresh. api/photo, api/logo, api/health, api/problem and api/measure are the same for everyone.
  matcher: ['/((?!_next/static|_next/image|favicon.svg|fonts/|api/stripe/|api/cron/|api/photo/|api/logo/|api/health|api/problem|api/measure|api/zoom/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)'],
}
