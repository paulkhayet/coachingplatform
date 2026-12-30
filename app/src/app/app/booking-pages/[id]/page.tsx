import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { siteUrl } from '@/lib/env'
import { defaultsFrom, type PageRow } from '../defaults'
import { BookingPageForm } from '../form'
import { updateBookingPage } from '../actions'
import { PageMenu, RestoreButton } from '../page-actions'
import { personKey } from '@/lib/booking/hosting'
import { hostsOf, paymentAccount } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { zoomForHost } from '@/lib/zoom/server'
import { bookingPath, embedCode } from '@/lib/booking/links'
import { EmbedCode } from './embed-code'
import { canAssignHosts } from '@/lib/roles'
import { PRO, TEAM } from '@/lib/billing/plans'
import { pagesInTheWay, workspacePlan } from '@/lib/billing/server'
import { groupsOf, groupsToChoose } from '../../team/groups/data'
import { coachOptions, hostSettings, swapsWith, usualHours } from '../hosts'
import { LimitText, SwappedOff } from '../limit-text'
import { senderLook } from '../look'
import { MissingConnections } from '../missing-connections'

export const metadata: Metadata = { title: 'Edit event type' }

export default async function EditBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; live?: string; off?: string; hosts?: string; copied?: string; restored?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const [{ id }, { saved, live, off, hosts, copied, restored }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const supabase = await createClient()
  const { data: p } = await supabase.from('booking_pages').select('*').eq('id', id).eq('business_id', business.id).eq('for_client_link', false).maybeSingle<PageRow>()
  if (!p) notFound()
  const canEdit = canAssignHosts(membership.role) || p.host_membership_id === membership.id
  if (p.archived_at) {
    return (
      <div className="grid max-w-2xl grid-cols-1 gap-6">
        <PageHeader title={p.title} back={{ href: '/app/booking-pages', label: 'Event types' }} />
        <Card>
          <CardContent className="grid justify-items-start gap-3">
            <p className="text-sm">This event type is archived, so nobody can book it. Restore it to change it or use it again.</p>
            {canEdit && <RestoreButton id={p.id} title={p.title} />}
          </CardContent>
        </Card>
      </div>
    )
  }

  const paymentsReady = Boolean(await paymentAccount(business.id))
  // A personal account has one host: its owner.
  const manager = canAssignHosts(membership.role) && business.kind !== 'personal'
  const hostChoice = manager
    ? { options: await coachOptions(business.id), mode: p.host_membership_id ? ('one' as const) : p.needs_everyone ? ('everyone' as const) : ('shared' as const), hostId: p.host_membership_id ?? '', people: p.host_membership_id ? [] : (await hostSettings(business.id)).get(p.id) ?? [], guestPicks: p.guest_picks, businessName: business.name }
    : undefined
  const [groups, meet, zoom, plan, inTheWay] = await Promise.all([
    business.kind === 'personal' ? [] : groupsOf(business.id),
    meetForHost(user),
    zoomForHost(user),
    workspacePlan(business.id),
    p.active ? null : pagesInTheWay(business.id, p.id),
  ])
  const canTurnOn = !inTheWay || Boolean(swapsWith(inTheWay, membership))
  const { data: swapped } = live && p.active && off && /^[0-9a-f-]{36}$/.test(off)
    ? await supabase.from('booking_pages').select('title').eq('id', off).eq('business_id', business.id).eq('active', false).maybeSingle<{ title: string }>()
    : { data: null }
  const publicPath = bookingPath(business.slug, p.slug)
  const personal = business.kind === 'personal'
  const people = p.active && p.guest_picks ? await hostsOf({ id: p.id, hostMembershipId: null }) : []

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={p.title} back={{ href: '/app/booking-pages', label: 'Event types' }} actions={
        <>
          {/* No link to hand out while it doesn't work (D-129). */}
          {p.active && <CopyButton text={`${siteUrl}${publicPath}`} />}
          {p.active && <Button asChild variant="outline" size="sm"><a href={publicPath} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>}
          {canEdit && <PageMenu id={p.id} title={p.title} on={p.active} />}
        </>
      }>
        {p.active && <span className="break-all">schedulefa.st{publicPath}</span>}
      </PageHeader>
      {live && p.active && <Alert variant="success"><AlertDescription>Guests can book this now. Copy its link and share it.</AlertDescription></Alert>}
      {swapped && <SwappedOff off={swapped.title} on={p.title} />}
      {!p.active && (
        <Alert variant="warning">
          <AlertTitle>{copied ? 'This is your copy. Guests can’t book it yet' : restored ? 'Restored. Guests can’t book it yet' : 'Guests can’t book this yet'}</AlertTitle>
          <AlertDescription>
            <p>
              {hosts === 'failed' && 'It was created, but its group of hosts couldn’t be saved, so choose them again. '}
              It’s turned off, so its link doesn’t work.{' '}
              {canEdit ? canTurnOn && 'When it’s ready, choose “Save and turn on” at the bottom. ' : 'Its host, an owner or an administrator can turn it on.'}
              {canEdit && inTheWay && <LimitText titles={inTheWay.map((o) => o.title)} swaps={canTurnOn} plan={personal ? PRO.name : TEAM.name} owner={membership.role === 'owner'} />}
            </p>
          </AlertDescription>
        </Alert>
      )}
      <MissingConnections page={p} personal={personal} />
      {/* Starts again after each save, with nothing left over from a mistake before it. */}
      <BookingPageForm key={p.updated_at} action={updateBookingPage.bind(null, p.id)} defaults={defaultsFrom(p)} usualHours={await usualHours(user.id, membership.id)} look={await senderLook({ business, user })} hostName={user.fullName} businessSlug={business.slug} groups={{ options: groupsToChoose(groups, { manages: manager, membershipId: membership.id }, p.group_id), current: p.group_id ?? '' }} submitLabel="Save changes" saved={Boolean(saved ?? live)} paymentsReady={paymentsReady} hostChoice={hostChoice} zoomAvailable={zoom.available} meetAvailable={meet.available} connectGoogle={!hostChoice && !meet.connected} connectZoom={!hostChoice && !zoom.connected} status={p.active ? 'on' : 'off'} full={!canTurnOn} upgradeTo={plan.plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name} />
      {p.active && <EmbedCode code={embedCode(siteUrl, business.slug, p.slug, p.title)} link={`schedulefa.st${publicPath}`} people={people.length > 1 ? people.map((h) => ({ query: `?with=${personKey(h, people)}`, name: h.name })) : []} />}
    </div>
  )
}
