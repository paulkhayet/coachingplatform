import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { createClient } from '@/lib/supabase/server'
import { timeZoneLabel } from '@/lib/time-zones'
import { requireWorkspace } from '@/lib/workspace'
import { localDay } from '@/lib/zoned-time'
import { formSetup } from '../../client-links/setup'
import { defaultsFrom, forOneOff, NEW_ONE_OFF, type PageRow } from '../../defaults'
import { createOneOff } from '../actions'
import { OneOffForm, type Start } from '../form'
import { myZone } from '../zone'

export const metadata: Metadata = { title: 'New one-off meeting' }

export default async function NewOneOffPage() {
  const workspace = await requireWorkspace()
  const { user, business } = workspace
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.oneOffs) redirect('/app/booking-pages/one-off')
  const supabase = await createClient()
  const [{ hostChoice, meetConnected, fields: { today: _today, ...fields } }, zone, { data: rows }] = await Promise.all([
    formSetup(workspace),
    myZone(user.id, business.timezone),
    supabase.from('booking_pages').select('*').eq('business_id', business.id).eq('for_client_link', false).is('archived_at', null).order('created_at').returns<PageRow[]>(),
  ])
  const starts: Start[] = (rows ?? []).map((r) => ({ id: r.id, label: r.title, defaults: forOneOff(defaultsFrom(r)), hostChoice: hostChoice(r) }))
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New one-off meeting" back={{ href: '/app/booking-pages/one-off', label: 'One-off meetings' }}>A link for a single meeting. Whoever books it first gets it, and then it stops working.</PageHeader>
      <OneOffForm action={createOneOff} blank={{ ...NEW_ONE_OFF, locationType: meetConnected ? 'google_meet' : NEW_ONE_OFF.locationType }} hostChoice={hostChoice()} starts={starts} today={localDay(new Date(), zone)} zone={timeZoneLabel(zone)} {...fields} />
    </div>
  )
}
