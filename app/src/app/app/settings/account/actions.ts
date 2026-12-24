'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { deleteAccount } from '@/lib/account/server'
import { signedInRecently } from '@/lib/recent-sign-in'
import { ACCOUNT_PATH } from '@/lib/settings-paths'
import { createClient } from '@/lib/supabase/server'
import { BUSINESS_COOKIE, requireWorkspace } from '@/lib/workspace'

export interface DeleteState {
  message?: string
}

/** Deletes the signed-in person's account and everything they own (D-084). It can't be undone. */
export async function deleteMyAccount(_prev: DeleteState, form: FormData): Promise<DeleteState> {
  const { user } = await requireWorkspace()
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!signedInRecently(data?.claims.amr)) redirect(ACCOUNT_PATH)
  if (String(form.get('confirm') ?? '').trim().toLowerCase() !== user.email.toLowerCase()) return { message: `Type ${user.email} to confirm.` }
  const problem = await deleteAccount({ id: user.id, email: user.email, name: user.fullName }, supabase.storage)
  if (problem) return { message: problem }
  // The sign-in is gone too; this clears what's left of it in the browser.
  await supabase.auth.signOut({ scope: 'local' })
  ;(await cookies()).delete(BUSINESS_COOKIE)
  redirect('/sign-in?deleted=1')
}
