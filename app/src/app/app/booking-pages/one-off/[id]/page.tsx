import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { PageHeader } from '@/components/ui/page-header'
import { bookedWith, clientLink, clientLinkUrl } from '@/lib/booking/client-links'
import { parseOpenTimes, typedTimes } from '@/lib/booking/open-times'
import { clientLinkPage } from '@/lib/booking/server'
import { createClient } from '@/lib/supabase/server'
import { timeZoneLabel } from '@/lib/time-zones'
import { requireWorkspace } from '@/lib/workspace'
import { localDay } from '@/lib/zoned-time'
import { canRunLink } from '../../client-links/access'
import { formSetup } from '../../client-links/setup'
import { defaultsFrom, type PageRow } from '../../defaults'
import { MissingConnections } from '../../missing-connections'
import { updateOneOff } from '../actions'
import { OneOffForm } from '../form'
import { OneOffMenu, TurnOnAgain } from '../menu'
import { myZone } from '../zone'

export const metadata: Metadata = { title: 'One-off meeting' }

export default async function OneOffPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const workspace = await requireWorkspace()
  const { user, business, membership } = workspace
  const [{ id }, { saved }] = await Promise.all([params, searchParams])
  const link = z.uuid().safeParse(id).success ? await clientLink(id) : null
  if (!link?.oneOff || link.businessId !== business.id || !canRunLink(membership, link)) notFound()
  const supabase = await createClient()
  const [{ data: row }, hosted, { hostChoice, fields: { today: _today, ...fields } }, zone, all] = await Promise.all([
    supabase.from('booking_pages').select('*').eq('id', link.page.id).maybeSingle<PageRow>(),
    clientLinkPage(link),
    formSetup(workspace),
    myZone(user.id, business.timezone),
    bookedWith([link.id]),
  ])
  if (!row) notFound()
  const url = clientLinkUrl(link.id)
  const booking = all.get(link.id)
  const times = parseOpenTimes(link.page.openTimes)
  const left = times?.filter((t) => t.end > new Date())

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={link.title} back={{ href: '/app/booking-pages/one-off', label: 'One-off meetings' }} actions={!link.endedAt && !booking && (
        <>
          {url && <CopyButton text={url} describe={`Copy the link for ${link.title}`} />}
          <OneOffMenu id={link.id} title={link.title} here />
        </>
      )}>
        {booking ? 'Booked' : link.endedAt ? 'Turned off' : 'Waiting for someone to book it'}
      </PageHeader>
      {booking ? (
        <Alert variant="info"><AlertDescription><p><Link href={`/app/bookings/${booking.id}`} className="font-medium underline underline-offset-2">{booking.guest} has booked this</Link>, so its link is used up. If the booking is cancelled, the link works again until you turn it off.</p></AlertDescription></Alert>
      ) : link.endedAt ? (
        <Alert variant="warning">
          <AlertTitle>This link is turned off</AlertTitle>
          <AlertDescription><p>Nobody can book with it.</p><div className="mt-1.5 flex flex-wrap items-center gap-2"><TurnOnAgain id={link.id} title={link.title} /></div></AlertDescription>
        </Alert>
      ) : !hosted ? (
        <Alert variant="warning"><AlertDescription>Nobody can host this now, so it can’t be booked. Choose who hosts below, then save.</AlertDescription></Alert>
      ) : left?.length === 0 && (
        <Alert variant="warning"><AlertDescription>All its times have passed, so it can’t be booked. Pick new ones below, then save.</AlertDescription></Alert>
      )}
      <MissingConnections page={row} personal={business.kind === 'personal'} />
      {/* Starts again after each save, with nothing left over from a mistake before it. */}
      <OneOffForm
        key={row.updated_at}
        action={updateOneOff.bind(null, link.id)}
        blank={defaultsFrom(row)}
        hostChoice={hostChoice(row)}
        times={left && typedTimes(left, zone)}
        today={localDay(new Date(), zone)}
        zone={timeZoneLabel(zone)}
        editing
        saved={Boolean(saved)}
        {...fields}
      />
    </div>
  )
}
