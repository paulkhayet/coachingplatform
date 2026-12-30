import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace, type Workspace } from '@/lib/workspace'
import { siteUrl } from '@/lib/env'
import { AccessForm } from './access-form'
import { accessFor, whoChanges } from './colleagues'
import { EventTypeDetails } from './details'
import { defaultsFrom, type PageRow } from '../defaults'
import { BookingPageForm } from '../form'
import { updateBookingPage } from '../actions'
import { PageMenu, RestoreButton } from '../page-actions'
import { personKey } from '@/lib/booking/hosting'
import { hostsOf, paymentAccount } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { zoomForHost } from '@/lib/zoom/server'
import { bookingPath, embedCode } from '@/lib/booking/links'
import { PARTS, isPart, type TemplatePart } from '@/lib/booking/template-parts'
import { EmbedCode } from './embed-code'
import { PRO, TEAM } from '@/lib/billing/plans'
import { pagesInTheWay, workspacePlan } from '@/lib/billing/server'
import { groupsToChoose } from '../../team/groups/data'
import { typeAccess } from '../access'
import { hostLabels, hostSettings, swapsWith, usualHours } from '../hosts'
import { LimitText, SwappedOff } from '../limit-text'
import { senderLook } from '../look'
import { MissingConnections } from '../missing-connections'

/** "Name, description, length, and price stay" */
const staying = (parts: TemplatePart[]) => {
  const words = parts.flatMap((p) => (p === 'where' ? ['place'] : PARTS[p].label.toLowerCase().split(' and ')))
  const text = new Intl.ListFormat('en-US').format(words)
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} ${words.length === 1 && !words[0].endsWith('s') ? 'stays' : 'stay'}`
}

export const metadata: Metadata = { title: 'Edit event type' }

export default async function EditBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; live?: string; off?: string; hosts?: string; copied?: string; restored?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const [{ id }, { saved, live, off, hosts, copied, restored }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const supabase = await createClient()
  const { data: p } = await supabase.from('booking_pages').select('*').eq('id', id).eq('business_id', business.id).eq('for_client_link', false).maybeSingle<PageRow>()
  if (!p) notFound()
  const access = await typeAccess({ business, membership })
  const canEdit = access.canEdit(p)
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

  if (!canEdit) return <ReadOnly page={p} business={business} membershipId={membership.id} group={access.groups.find((g) => g.id === p.group_id)?.name} numbers={access.sees(p) && (await workspacePlan(business.id)).limits.analytics} />

  const paymentsReady = Boolean(await paymentAccount(business.id))
  const sharedBy = (await hostSettings(business.id)).get(p.id) ?? []
  const choice = await access.hosts({ ...p, hosts: sharedBy.map((h) => h.id) })
  const hostChoice = choice
    ? { ...choice, ...(access.manages ? {} : { me: membership.id }), mode: p.host_membership_id ? ('one' as const) : p.needs_everyone ? ('everyone' as const) : ('shared' as const), hostId: p.host_membership_id ?? '', people: p.host_membership_id ? [] : sharedBy, guestPicks: p.guest_picks, businessName: business.name }
    : undefined
  const [meet, zoom, plan, inTheWay] = await Promise.all([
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
  const { data: template } = p.template_id ? await supabase.from('event_type_templates').select('id, locked').eq('id', p.template_id).maybeSingle<{ id: string; locked: string[] }>() : { data: null }
  const kept = template?.locked.filter(isPart) ?? []
  const colleagues = access.gives(p) ? await accessFor(p, business.id, access.groups) : null
  const people = p.active && p.guest_picks ? await hostsOf({ id: p.id, hostMembershipId: null }) : []

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={p.title} back={{ href: '/app/booking-pages', label: 'Event types' }} actions={
        <>
          {/* No link to hand out while it doesn't work (D-129). */}
          {p.active && <CopyButton text={`${siteUrl}${publicPath}`} />}
          {p.active && <Button asChild variant="outline" size="sm"><a href={publicPath} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>}
          <PageMenu id={p.id} title={p.title} on={p.active} />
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
              {canTurnOn && 'When it’s ready, choose “Save and turn on” at the bottom. '}
              {inTheWay && <LimitText titles={inTheWay.map((o) => o.title)} swaps={canTurnOn} plan={personal ? PRO.name : TEAM.name} owner={membership.role === 'owner'} />}
            </p>
          </AlertDescription>
        </Alert>
      )}
      <MissingConnections page={p} personal={personal} />
      {template && (
        <Alert>
          <AlertTitle>{p.host_membership_id === membership.id ? 'This is your copy of a template' : 'This is a copy of a template'}</AlertTitle>
          <AlertDescription><p>{kept.length ? `${staying(kept)} the same for everyone who has it. You can change the rest.` : 'You can change all of it.'}{access.manages && <> <Link href={`/app/booking-pages/templates/${template.id}`} className="text-primary font-medium hover:underline">Open the template</Link></>}</p></AlertDescription>
        </Alert>
      )}
      {/* Starts again after each save, with nothing left over from a mistake before it. */}
      <BookingPageForm key={p.updated_at} kept={kept} action={updateBookingPage.bind(null, p.id)} defaults={defaultsFrom(p)} usualHours={await usualHours(user.id, membership.id)} look={await senderLook({ business, user })} hostName={user.fullName} businessSlug={business.slug} groups={{ options: groupsToChoose(access.groups, { manages: access.manages, membershipId: membership.id }, p.group_id), current: p.group_id ?? '' }} submitLabel="Save changes" saved={Boolean(saved ?? live)} paymentsReady={paymentsReady} hostChoice={hostChoice} zoomAvailable={zoom.available} meetAvailable={meet.available} connectGoogle={!meet.connected} connectZoom={!zoom.connected} status={p.active ? 'on' : 'off'} full={!canTurnOn} upgradeTo={plan.plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name} />
      {colleagues && colleagues.people.length > 0 && <AccessForm pageId={p.id} {...colleagues} />}
      {p.active && <EmbedCode code={embedCode(siteUrl, business.slug, p.slug, p.title)} link={`schedulefa.st${publicPath}`} people={people.length > 1 ? people.map((h) => ({ query: `?with=${personKey(h, people)}`, name: h.name })) : []} />}
    </div>
  )
}

/** For people on the team who can't change it. */
async function ReadOnly({ page, business, membershipId, group, numbers }: { page: PageRow; business: Workspace['business']; membershipId: string; group?: string; numbers: boolean }) {
  const host = (await hostLabels(business.id, membershipId))({ id: page.id, hostId: page.host_membership_id, together: page.needs_everyone })
  const path = bookingPath(business.slug, page.slug)
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={page.title} back={{ href: '/app/booking-pages', label: 'Event types' }} actions={page.active && (
        <>
          <CopyButton text={`${siteUrl}${path}`} />
          <Button asChild variant="outline" size="sm"><a href={path} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>
          {page.host_membership_id === membershipId && <Button asChild variant="outline" size="sm"><Link href={`/app/booking-pages/times?type=${page.id}`}>Times for an email</Link></Button>}
        </>
      )}>
        {page.active && <span className="break-all">schedulefa.st{path}</span>}
      </PageHeader>
      {!page.active && <Alert variant="warning"><AlertTitle>Guests can’t book this yet</AlertTitle><AlertDescription>It’s turned off, so its link doesn’t work.</AlertDescription></Alert>}
      <EventTypeDetails page={page} host={host} group={group} ask={whoChanges(page, group)} numbers={numbers} />
    </div>
  )
}
