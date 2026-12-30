import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { PageHeader } from '@/components/ui/page-header'
import { clientLink, clientLinkUrl, isOver, lastDayOf } from '@/lib/booking/client-links'
import { clientLinkPage } from '@/lib/booking/server'
import { leftText } from '@/lib/booking/sessions-left'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { localDay } from '@/lib/zoned-time'
import { defaultsFrom, type PageRow } from '../../defaults'
import { MissingConnections } from '../../missing-connections'
import { canRunLink } from '../access'
import { updateClientLink } from '../actions'
import { ClientLinkForm } from '../form'
import { ClientLinkMenu, TurnOnAgain } from '../link-actions'
import { formSetup } from '../setup'

export const metadata: Metadata = { title: 'Client link' }

export default async function ClientLinkPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  const [{ id }, { saved }] = await Promise.all([params, searchParams])
  const link = z.uuid().safeParse(id).success ? await clientLink(id) : null
  if (!link || link.oneOff || link.businessId !== business.id || !canRunLink(membership, link)) notFound()
  const supabase = await createClient()
  const [{ data: row }, hosted, { hostChoice, fields }] = await Promise.all([
    supabase.from('booking_pages').select('*').eq('id', link.page.id).maybeSingle<PageRow>(),
    clientLinkPage(link),
    formSetup(workspace),
  ])
  if (!row) notFound()
  const url = clientLinkUrl(link.id)
  const over = isOver(link)
  const until = link.page.bookableUntil

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={link.guestName} back={{ href: '/app/booking-pages/client-links', label: 'Client links' }} actions={!link.endedAt && (
        <>
          {url && <CopyButton text={url} describe={`Copy the link for ${link.guestName}`} />}
          <ClientLinkMenu id={link.id} name={link.guestName} email={link.guestEmail} canEmail={Boolean(hosted) && !over && link.left !== 0} here />
        </>
      )}>
        {leftText(link)}
      </PageHeader>
      {link.endedAt ? (
        <Alert variant="warning">
          <AlertTitle>This link is turned off</AlertTitle>
          <AlertDescription><p>{link.guestName} can’t book with it. What they’ve already booked is still on.</p><div className="mt-1.5 flex flex-wrap items-center gap-2"><TurnOnAgain id={link.id} name={link.guestName} /></div></AlertDescription>
        </Alert>
      ) : over ? (
        <Alert variant="warning"><AlertDescription>Its last day was {lastDayOf(link)}, so they can’t book with it. Choose a later day to change that.</AlertDescription></Alert>
      ) : !hosted && (
        <Alert variant="warning"><AlertDescription>Nobody can host this now, so they can’t book it. Choose who hosts below, then save.</AlertDescription></Alert>
      )}
      <MissingConnections page={row} personal={business.kind === 'personal'} />
      {/* Starts again after each save, with nothing left over from a mistake before it. */}
      <ClientLinkForm
        key={row.updated_at}
        action={updateClientLink.bind(null, link.id)}
        client={{ name: link.guestName, email: link.guestEmail, sessions: String(link.total ?? ''), noLimit: link.total === null, until: until ? localDay(new Date(until.getTime() - 1), business.timezone) : '' }}
        blank={defaultsFrom(row)}
        hostChoice={hostChoice(row)}
        used={link.used}
        editing
        saved={Boolean(saved)}
        {...fields}
      />
    </div>
  )
}
