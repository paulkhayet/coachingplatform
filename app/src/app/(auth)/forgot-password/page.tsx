import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { ForgotPasswordForm } from '../forms'

export const metadata: Metadata = { title: 'Reset your password' }

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  // Someone changing their password from Settings is signed in, so their email is already known.
  const { data } = await (await createClient()).auth.getClaims()
  return <ForgotPasswordForm email={data?.claims.email} notice={error ? 'That link has expired or was already used. Ask for a new one below.' : undefined} />
}
