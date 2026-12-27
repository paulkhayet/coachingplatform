'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { deleteAccount } from '@/lib/account/server'
import { signedInRecently } from '@/lib/recent-sign-in'
import { DELETE_ACCOUNT_PATH } from '@/lib/settings-paths'
import { createClient } from '@/lib/supabase/server'
import { BUSINESS_COOKIE, getUser } from '@/lib/workspace'

export interface DeleteState {
  message?: string
}

/** Deletes the signed-in person's account and everything they own (D-084). It can't be undone. They may have no business (D-135). */
export async function deleteMyAccount(_prev: DeleteState, form: FormData): Promise<DeleteState> {
  const user = await getUser()
  if (!user?.email) redirect(`/sign-in?next=${DELETE_ACCOUNT_PATH}`)
  const supabase = await createClient()
  const [{ data }, { data: profile }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle<{ full_name: string | null }>(),
  ])
  if (!signedInRecently(data?.claims.amr)) redirect(DELETE_ACCOUNT_PATH)
  if (String(form.get('confirm') ?? '').trim().toLowerCase() !== user.email.toLowerCase()) return { message: `Type ${user.email} to confirm.` }
  const problem = await deleteAccount({ id: user.id, email: user.email, name: profile?.full_name || user.email }, supabase.storage)
  if (problem) return { message: problem }
  // The sign-in is gone too; this clears what's left of it in the browser.
  await supabase.auth.signOut({ scope: 'local' })
  ;(await cookies()).delete(BUSINESS_COOKIE)
  redirect('/sign-in?deleted=1')
}
