import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { signedInRecently } from '@/lib/recent-sign-in'
import { createClient } from '@/lib/supabase/server'
import { NewPasswordForm } from '../forms'

export const metadata: Metadata = { title: 'Choose a new password' }

/** Where the emailed link lands, already signed in by /auth/confirm. Also reached from Settings → Account. */
export default async function ResetPasswordPage() {
  const { data } = await (await createClient()).auth.getClaims()
  if (!signedInRecently(data?.claims.amr)) redirect('/forgot-password')
  return <NewPasswordForm email={data?.claims.email ?? ''} />
}
