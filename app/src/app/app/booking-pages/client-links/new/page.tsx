import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { clientLinksFor } from '@/lib/booking/client-links'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { defaultsFrom, forClient, NEW_CLIENT_LINK, type PageRow } from '../../defaults'
import { linksHostedBy } from '../access'
import { createClientLink } from '../actions'
import { ClientLinkForm, type Start } from '../form'
import { formSetup } from '../setup'

export const metadata: Metadata = { title: 'New client link' }

/** The newest ones are what the next client is most likely to get too. */
const MOST_LINKS = 20

export default async function NewClientLinkPage() {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.clientLinks) redirect('/app/booking-pages/client-links')
  const supabase = await createClient()
  const [{ hostChoice, meetConnected, fields }, links, { data: rows }] = await Promise.all([
    formSetup(workspace),
    clientLinksFor(business.id, linksHostedBy(membership)),
    supabase.from('booking_pages').select('*').eq('business_id', business.id).is('archived_at', null).order('created_at').returns<(PageRow & { for_client_link: boolean })[]>(),
  ])
  const settingsOf = new Map(rows?.map((r) => [r.id, r]))
  const starts: Start[] = [
    ...(rows ?? []).filter((r) => !r.for_client_link).map((r) => ({ id: r.id, label: r.title, link: false, defaults: forClient(defaultsFrom(r)), hostChoice: hostChoice(r) })),
    ...links.slice(0, MOST_LINKS).flatMap((l) => {
      const r = settingsOf.get(l.page.id)
      return r ? [{ id: r.id, label: `${r.title} for ${l.guestName}`, link: true, defaults: defaultsFrom(r), hostChoice: hostChoice(r) }] : []
    }),
  ]
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New client link" back={{ href: '/app/booking-pages/client-links', label: 'Client links' }}>A private link for one client. Set it up however you’ve agreed with them.</PageHeader>
      <ClientLinkForm action={createClientLink} blank={{ ...NEW_CLIENT_LINK, locationType: meetConnected ? 'google_meet' : NEW_CLIENT_LINK.locationType }} hostChoice={hostChoice()} starts={starts} {...fields} />
    </div>
  )
}
