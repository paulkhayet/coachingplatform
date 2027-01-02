import 'server-only'

import { cookies } from 'next/headers'
import type { MemberRole } from '@/db/schema'
import { createClient } from '@/lib/supabase/server'
import { BUSINESS_COOKIE } from '@/lib/workspace'

type Row = { role: MemberRole; business: { id: string; name: string; kind: 'personal' | 'business' } | null }

/** Every account someone is in, and the one they last had open. Unlike `requireWorkspace`, having none is fine. */
export async function myAccounts(userId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('memberships').select('role, business:businesses(id, name, kind)')
    .eq('user_id', userId).eq('status', 'active').order('created_at', { ascending: true }).returns<Row[]>()
  if (error) throw new Error(`Couldn't load your accounts: ${error.message}`)
  return {
    accounts: data.flatMap(({ role, business }) => (business ? [{ businessId: business.id, name: business.name, kind: business.kind, role }] : [])),
    current: (await cookies()).get(BUSINESS_COOKIE)?.value,
  }
}
