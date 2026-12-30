import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { buyersOf } from '@/lib/booking/offers'
import { createClient } from '@/lib/supabase/server'
import { formSetup } from '@/app/app/booking-pages/client-links/setup'
import { defaultsFrom, type PageRow } from '@/app/app/booking-pages/defaults'
import { MissingConnections } from '@/app/app/booking-pages/missing-connections'
import { myOffer } from '../../../offers'
import { updatePackage } from '../../actions'
import { PackageForm } from '../../form'

export const metadata: Metadata = { title: 'Edit package' }

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  const found = await myOffer((await params).id)
  if (!found?.offer.sessions || !found.offer.bookingPageId) notFound()
  const { offer, business } = found
  const supabase = await createClient()
  const [{ data: row }, buyers, { hostChoice, fields }] = await Promise.all([supabase.from('booking_pages').select('*').eq('id', offer.bookingPageId!).maybeSingle<PageRow>(), buyersOf(offer.id), formSetup(found)])
  if (!row) notFound()
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="Edit package" back={{ href: `/app/payments/packages/${offer.id}`, label: offer.title }} />
      <MissingConnections page={row} personal={business.kind === 'personal'} />
      <PackageForm action={updatePackage.bind(null, offer.id)} about={{ name: offer.title, sessions: String(offer.sessions), price: String(offer.priceCents / 100) }} blank={defaultsFrom(row)} hostChoice={hostChoice(row)} sold={buyers.length} editing {...fields} />
    </div>
  )
}
