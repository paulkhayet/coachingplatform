import type { Metadata } from 'next'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import Link from 'next/link'
import { ChevronRight, ExternalLink, Link2, MapPin, Phone, Plus, Video } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { Fold, Folds } from '@/components/ui/fold'
import { PageHeader } from '@/components/ui/page-header'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import { siteUrl } from '@/lib/env'
import type { BookingPageInput } from '@/lib/booking/schemas'
import { describeHours, parseWeeklyHours } from '@/lib/slots'
import { createClient } from '@/lib/supabase/server'
import { cn } from '@/lib/utils'
import { requireWorkspace } from '@/lib/workspace'
import { canAssignHosts } from '@/lib/roles'
import { coachOptions, sharedHosts } from './hosts'
import { SwappedOff } from './limit-text'
import { EventTypeTabs } from './tabs'
import { PageMenu, RestoreButton, TurnOnButton } from './page-actions'

export const metadata: Metadata = { title: 'Event types' }

type Row = {
  id: string
  title: string
  slug: string
  description: string | null
  duration_minutes: number
  lengths: unknown
  location_type: BookingPageInput['locationType']
  price_cents: number | null
  active: boolean
  host_membership_id: string | null
  needs_everyone: boolean
  archived_at: string | null
  places: number | null
  hours: unknown
  needs_approval: boolean
  unlisted: boolean
}

const locationLabels = { google_meet: 'Google Meet', video_link: 'Video call', zoom: 'Zoom', phone: 'Phone call', in_person: 'In person' } satisfies Record<Row['location_type'], string>

const options = (page: Row) => lengthOptions({ durationMinutes: page.duration_minutes, priceCents: page.price_cents, lengths: page.lengths })

const locationIcons = { google_meet: Video, video_link: Video, zoom: Video, phone: Phone, in_person: MapPin } satisfies Record<Row['location_type'], unknown>

function EventType({ page, host, publicPath, canEdit, othersOn, justOff }: { page: Row; host: string | null; publicPath: string; canEdit: boolean; /** How many are on. When that changes, so may the reason this one couldn’t be. */ othersOn: number; /** Turning another one on has just turned it off (D-130). */ justOff: boolean }) {
  const Icon = locationIcons[page.location_type]
  const price = priceText(options(page))
  return (
    <li className={cn('has-[h2_a:focus-visible]:ring-ring relative flex items-start gap-x-3.5 px-4 py-4 transition-colors has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset first:rounded-t-xl last:rounded-b-xl sm:px-5 @2xl:items-center', justOff ? 'bg-warning/12' : 'hover:bg-muted/60')}>
      <span aria-hidden="true" className={cn('grid size-10 shrink-0 place-items-center rounded-lg', page.active ? 'bg-accent text-primary' : 'bg-muted text-muted-foreground')}><Icon className="size-4.5" /></span>
      <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
        <div className="grid min-w-0 gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 text-sm font-semibold break-words">
              <Link href={`/app/booking-pages/${page.id}`} aria-label={`${canEdit ? 'Edit' : 'View details'}: ${page.title}`} className="outline-none after:absolute after:inset-0">{page.title}</Link>
            </h2>
            {!page.active && <StatusBadge tone="warning">{justOff ? 'Just turned off' : 'Off'}, so guests can’t book it</StatusBadge>}
          </div>
          <Dots>{[
            lengthText(options(page), 'min'),
            locationLabels[page.location_type],
            canEdit && price && `${price}${page.places ? ' a guest' : ''}`,
            page.places && `Up to ${page.places} guests at a time`,
          ]}</Dots>
          <Dots>{[
            host && (host === 'You' ? 'Hosted by you' : host),
            page.needs_approval && (host && host !== 'You' ? 'The host accepts each booking' : 'You accept each booking'),
            page.unlisted && 'Hidden from your booking page',
            page.hours !== null && describeHours(parseWeeklyHours(page.hours)),
          ]}</Dots>
        </div>
        {!page.active && canEdit && <div className="relative z-1 flex max-w-64 flex-wrap items-center gap-1.5 justify-self-start"><TurnOnButton key={othersOn} id={page.id} title={page.title} /></div>}
        {page.active && (
          <div className="relative z-1 -ml-0.5 flex items-center gap-1 justify-self-start">
            <CopyButton text={`${siteUrl}${publicPath}`} describe={`Copy the link to ${page.title}`} />
            <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground"><a href={publicPath} target="_blank" rel="noreferrer" title="Open page" aria-label={`Open booking page: ${page.title}`}><ExternalLink /></a></Button>
          </div>
        )}
      </div>
      {canEdit && <div className="relative z-1 -mr-2 flex max-w-44 shrink-0 flex-wrap justify-end text-right"><PageMenu id={page.id} title={page.title} on={page.active} /></div>}
      <ChevronRight className="text-muted-foreground/70 size-4 shrink-0 @max-2xl:mt-2" aria-hidden="true" />
    </li>
  )
}

export default async function BookingPagesPage({ searchParams }: { searchParams: Promise<{ archived?: string; swapped?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const plan = await workspacePlan(business.id)
  const manager = canAssignHosts(membership.role)
  const supabase = await createClient()
  const [{ data: all, error }, coaches, shared, { archived: justArchived, swapped }] = await Promise.all([
    supabase.from('booking_pages')
      .select('id, title, slug, description, duration_minutes, lengths, location_type, price_cents, active, host_membership_id, needs_everyone, archived_at, places, hours, needs_approval, unlisted')
      .eq('business_id', business.id)
      .order('created_at')
      .returns<Row[]>(),
    coachOptions(business.id),
    sharedHosts(business.id),
    searchParams,
  ])
  const pages = all?.filter((p) => !p.archived_at)
  const activePages = pages?.filter((p) => p.active) ?? []
  const on = activePages.length
  // Turning one on has just turned this one off (D-130).
  const justOff = on === 1 ? pages?.find((p) => p.id === swapped && !p.active) : undefined
  const archived = (all ?? []).filter((p) => p.archived_at).sort((a, b) => b.archived_at!.localeCompare(a.archived_at!))
  const canEdit = (p: Row) => manager || p.host_membership_id === membership.id
  const putAway = archived.find((p) => p.id === justArchived)
  const nameOf = new Map(coaches.map((c) => [c.id, c.name]))
  const hostLabel = (p: Row) => {
    if (p.host_membership_id) return p.host_membership_id === membership.id ? 'You' : nameOf.get(p.host_membership_id) ?? 'Former member'
    const hosts = shared.get(p.id) ?? []
    if (hosts.length === 0) return 'Nobody chosen'
    if (hosts.length === 1) return hosts[0] === membership.id ? 'You' : nameOf.get(hosts[0]) ?? '1 selected person'
    return p.needs_everyone ? `${hosts.length} people together` : `Any of ${hosts.length} people`
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Event types" actions={<Button asChild><Link href="/app/booking-pages/new"><Plus /> New event type</Link></Button>}>
        {manager && !personal ? 'What people can book with you or your team. Each one has its own link.' : 'What people can book with you. Each one has its own link.'}
      </PageHeader>
      <EventTypeTabs current="types" />
      {justOff && <SwappedOff off={justOff.title} on={activePages[0].title} />}
      {putAway && <Alert variant="success"><AlertDescription>“{putAway.title}” is archived, and its link no longer takes bookings. Bookings you already have aren’t affected.</AlertDescription></Alert>}
      {error ? (
        <Alert variant="destructive"><AlertDescription>Couldn’t load your event types. Refresh the page to try again.</AlertDescription></Alert>
      ) : !pages?.length ? (
        <Empty icon={Link2} title={archived.length ? 'No event types in use' : 'No event types yet'} action={<Button asChild variant="outline"><Link href="/app/booking-pages/new"><Plus aria-hidden="true" /> New event type</Link></Button>}>
          Create one, share its link, and people can book times that fit your availability.
        </Empty>
      ) : (
        <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
          {pages.map((page) => (
            <EventType key={page.id} page={page} host={personal ? null : hostLabel(page)} publicPath={bookingPath(business.slug, page.slug)} canEdit={canEdit(page)} othersOn={on} justOff={page.id === justOff?.id} />
          ))}
        </ul>
      )}
      {plan.plan === 'free' && on >= 1 && (
        <UpgradeNotice title="That’s the free plan’s one active event type" owner={membership.role === 'owner'} personal={personal}>
          {personal
            ? `Pro includes unlimited event types, reminder emails and your own color: ${formatCents(PRO.cents)}, once.`
            : `Team includes unlimited event types, reminder emails and your own color: ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`} You can still add more{on === 1 ? '. Turning one on turns the other off.' : ' and keep them turned off.'}
        </UpgradeNotice>
      )}
      {archived.length > 0 && (
        <Folds>
          <Fold title="Archived" summary={`${archived.length} ${archived.length === 1 ? 'event type' : 'event types'}`} startOpen={Boolean(putAway)}>
            <ul className="-my-3 divide-y">
              {archived.map((page) => (
                <li key={page.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium break-words">{page.title}</p>
                    <Dots>{[lengthText(options(page), 'min'), locationLabels[page.location_type]]}</Dots>
                  </div>
                  {canEdit(page) && <RestoreButton id={page.id} title={page.title} />}
                </li>
              ))}
            </ul>
          </Fold>
        </Folds>
      )}
    </div>
  )
}
