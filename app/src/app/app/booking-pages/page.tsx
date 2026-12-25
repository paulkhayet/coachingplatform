import type { Metadata } from 'next'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import Link from 'next/link'
import { ArrowRight, ExternalLink, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import type { BookingPageInput } from '@/lib/booking/schemas'
import { describeHours, parseWeeklyHours } from '@/lib/slots'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { canAssignHosts } from '@/lib/roles'
import { coachOptions, sharedHosts } from './hosts'
import { PageMenu, RestoreButton } from './page-actions'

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
}

const locationLabels = { google_meet: 'Google Meet', video_link: 'Video call', zoom: 'Zoom', phone: 'Phone call', in_person: 'In person' } satisfies Record<Row['location_type'], string>

const options = (page: Row) => lengthOptions({ durationMinutes: page.duration_minutes, priceCents: page.price_cents, lengths: page.lengths })

function BookingPageCard({ page, host, publicPath, canEdit, showPrice }: { page: Row; host: string | null; publicPath: string; canEdit: boolean; showPrice: boolean }) {
  const action = canEdit ? 'Edit' : 'View details'
  return (
    <Card className="gap-4 pb-0">
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 text-base leading-snug font-semibold break-words">{page.title}</h2>
          <StatusBadge tone={page.active ? 'success' : 'neutral'}>{page.active ? 'Live' : 'Off'}</StatusBadge>
        </div>
        {page.description && <CardDescription className="line-clamp-2 break-words">{page.description}</CardDescription>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {canEdit && showPrice && (
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{priceText(options(page)) ?? 'Free'}</span>
            {page.price_cents !== null && <span className="text-muted-foreground text-sm">/ {page.places ? 'guest' : 'booking'}</span>}
          </div>
        )}
        <dl className="bg-muted/60 grid grid-cols-2 gap-3 rounded-lg px-3 py-2.5">
          <div>
            <dt className="text-muted-foreground text-xs">Duration</dt>
            <dd className="mt-0.5 text-sm font-medium">{lengthText(options(page), 'min')}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Meeting type</dt>
            <dd className="mt-0.5 text-sm font-medium">{locationLabels[page.location_type]}</dd>
          </div>
          {page.places && <div className="col-span-2">
            <dt className="text-muted-foreground text-xs">Group event</dt>
            <dd className="mt-0.5 text-sm font-medium">Up to {page.places} guests at a time</dd>
          </div>}
          {page.needs_approval && <div className="col-span-2">
            <dt className="text-muted-foreground text-xs">Approval</dt>
            <dd className="mt-0.5 text-sm font-medium">{host && host !== 'You' ? 'The host accepts each booking' : 'You accept each booking'}</dd>
          </div>}
          {page.hours !== null && <div className="col-span-2">
            <dt className="text-muted-foreground text-xs">Hours</dt>
            <dd className="mt-0.5 text-sm font-medium break-words">{describeHours(parseWeeklyHours(page.hours))}</dd>
          </div>}
          {host && <div className="col-span-2">
            <dt className="text-muted-foreground text-xs">Host</dt>
            <dd className="mt-0.5 text-sm font-medium break-words">{host}</dd>
          </div>}
        </dl>
        <p className="text-muted-foreground font-mono text-xs break-all">schedulefa.st{publicPath}</p>
      </CardContent>
      <CardFooter className="mt-auto flex-wrap justify-between gap-2 border-t py-3">
        <Button asChild variant="outline" size="sm">
          <Link href={`/app/booking-pages/${page.id}`} aria-label={`${action}: ${page.title}`}>{action} <ArrowRight aria-hidden="true" /></Link>
        </Button>
        <div className="flex items-center gap-1">
          {page.active && (
            <Button asChild variant="ghost" size="sm">
              <a href={publicPath} target="_blank" rel="noreferrer" aria-label={`Open booking page: ${page.title}`}>Open page <ExternalLink aria-hidden="true" /></a>
            </Button>
          )}
          {canEdit && <PageMenu id={page.id} title={page.title} />}
        </div>
      </CardFooter>
    </Card>
  )
}

export default async function BookingPagesPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const plan = await workspacePlan(business.id)
  const manager = canAssignHosts(membership.role)
  const supabase = await createClient()
  const [{ data: all, error }, coaches, shared, { archived: justArchived }] = await Promise.all([
    supabase.from('booking_pages')
      .select('id, title, slug, description, duration_minutes, lengths, location_type, price_cents, active, host_membership_id, needs_everyone, archived_at, places, hours, needs_approval')
      .eq('business_id', business.id)
      .order('created_at')
      .returns<Row[]>(),
    coachOptions(business.id),
    sharedHosts(business.id),
    searchParams,
  ])
  const pages = all?.filter((p) => !p.archived_at)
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
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Event types</h1>
          <p className="text-muted-foreground mt-1 text-sm">{manager && !personal ? 'What people can book with you or your team. Each one has its own link.' : 'What people can book with you. Each one has its own link.'}</p>
        </div>
        <Button asChild><Link href="/app/booking-pages/new"><Plus /> New event type</Link></Button>
      </div>
      {putAway && <Alert variant="success"><AlertDescription>“{putAway.title}” is archived, and its link no longer takes bookings. Bookings you already have aren’t affected.</AlertDescription></Alert>}
      {plan.plan === 'free' && (pages?.filter((p) => p.active).length ?? 0) >= 1 && (
        <UpgradeNotice title="You’re using the free plan’s one active event type" owner={membership.role === 'owner'} personal={personal}>
          {personal
            ? `Pro includes unlimited event types, reminder emails, your own questions and charging for bookings: ${formatCents(PRO.cents)}, once.`
            : `Team includes unlimited event types, reminder emails, your own questions and charging for bookings: ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`} You can still add more and keep them turned off.
        </UpgradeNotice>
      )}
      {error ? (
        <Alert variant="destructive"><AlertDescription>Couldn’t load your event types. Refresh the page to try again.</AlertDescription></Alert>
      ) : !pages?.length ? (
        <Card>
          <CardHeader>
            <CardTitle>{archived.length ? 'No event types in use' : 'No event types yet'}</CardTitle>
            <CardDescription>Create one, share its link, and people can book times that fit your availability.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-4">
          {pages.map((page) => (
            <BookingPageCard key={page.id} page={page} host={personal ? null : hostLabel(page)} showPrice={plan.limits.paidCalls || page.price_cents !== null} publicPath={bookingPath(business.slug, page.slug)} canEdit={canEdit(page)} />
          ))}
        </div>
      )}
      {archived.length > 0 && (
        <details open={Boolean(putAway)} className="group">
          <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-sm font-medium">Archived ({archived.length})</summary>
          <Card className="mt-3 py-2">
            <CardContent>
              <ul className="divide-y">
                {archived.map((page) => (
                  <li key={page.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="text-sm font-medium break-words">{page.title}</p>
                      <p className="text-muted-foreground text-xs">{lengthText(options(page), 'min')} · {locationLabels[page.location_type]}</p>
                    </div>
                    {canEdit(page) && <RestoreButton id={page.id} title={page.title} />}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </details>
      )}
    </div>
  )
}
