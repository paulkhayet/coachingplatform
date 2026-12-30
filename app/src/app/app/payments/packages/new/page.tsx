import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { offersFor } from '@/lib/booking/offers'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { formSetup } from '@/app/app/booking-pages/client-links/setup'
import { defaultsFrom, forClient, NEW_CLIENT_LINK, type PageRow } from '@/app/app/booking-pages/defaults'
import { createPackage } from '../actions'
import { PackageForm, type Start } from '../form'

export const metadata: Metadata = { title: 'New package' }

export default async function NewPackagePage() {
  const workspace = await requireWorkspace()
  const { business } = workspace
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.selling) redirect('/app/payments/packages')
  const supabase = await createClient()
  const [{ hostChoice, meetConnected, fields }, packages, { data: rows }] = await Promise.all([
    formSetup(workspace),
    offersFor(business.id, 'package'),
    supabase.from('booking_pages').select('*').eq('business_id', business.id).is('archived_at', null).order('created_at').returns<(PageRow & { for_client_link: boolean })[]>(),
  ])
  const settingsOf = new Map(rows?.map((r) => [r.id, r]))
  const starts: Start[] = [
    ...(rows ?? []).filter((r) => !r.for_client_link).map((r) => ({ id: r.id, label: r.title, package: false, defaults: forClient(defaultsFrom(r)), hostChoice: hostChoice(r) })),
    ...packages.flatMap((p) => {
      const r = settingsOf.get(p.bookingPageId!)
      return r ? [{ id: r.id, label: p.title, package: true, defaults: defaultsFrom(r), hostChoice: hostChoice(r) }] : []
    }),
  ]
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New package" back={{ href: '/app/payments/packages', label: 'Packages' }}>Several sessions for one price. Say what people get, then how the sessions work.</PageHeader>
      <PackageForm action={createPackage} blank={{ ...NEW_CLIENT_LINK, locationType: meetConnected ? 'google_meet' : NEW_CLIENT_LINK.locationType }} hostChoice={hostChoice()} starts={starts} {...fields} />
    </div>
  )
}
