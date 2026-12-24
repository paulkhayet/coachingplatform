import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { RESET_PASSWORD_PATH } from '@/lib/recent-sign-in'
import { createClient } from '@/lib/supabase/server'
import { safeNext } from '@/lib/validation'

/** Handles Supabase email links (confirmation, sign-in link, recovery: token_hash or PKCE code) and Google sign-in (code). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const next = safeNext(searchParams.get('next'))
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  const supabase = await createClient()

  let ok = false
  if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error
  else if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error

  // Google failures (cancelled, provider error) come back with ?error=… and no code.
  const failure = searchParams.get('via') === 'google' ? 'oauth' : 'link'
  // A dead password-reset link goes back to where they can ask for another.
  const retry = next === RESET_PASSWORD_PATH ? '/forgot-password' : '/sign-in'
  return NextResponse.redirect(new URL(ok ? next : `${retry}?error=${failure}`, origin))
}
