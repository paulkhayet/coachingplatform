import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { siteUrl } from '@/lib/env'
import type { PageDefaults } from '../defaults'
import { BookingPageForm } from '../form'
import { updateBookingPage } from '../actions'
import { PageMenu, RestoreButton } from '../page-actions'
import { pageHosts, paymentAccount } from '@/lib/booking/server'
import { meetForHost, withoutGoogleCalendar } from '@/lib/google/server'
import { withoutZoom, zoomForHost } from '@/lib/zoom/server'
import { bookingPath, embedCode } from '@/lib/booking/links'
import { EmbedCode } from './embed-code'
import { parseLengths } from '@/lib/booking/lengths'
import { parseQuestions } from '@/lib/booking/questions'
import { DEFAULT_REMINDERS } from '@/lib/booking/reminders'
import { canAssignHosts } from '@/lib/roles'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { parseWeeklyHours } from '@/lib/slots'
import { coachOptions, sharedHosts, usualHours } from '../hosts'

export const metadata: Metadata = { title: 'Edit event type' }

type Row = {
  id: string
  title: string
  slug: string
  description: string | null
  duration_minutes: number
  lengths: unknown
  location_type: string
  location_detail: string | null
  min_notice_minutes: number
  window_days: number
  buffer_before_minutes: number
  buffer_after_minutes: number
  max_per_day: number | null
  active: boolean
  price_cents: number | null
  refund_cutoff_hours: number
  questions: unknown
  ask_notes: boolean
  allow_others: boolean
  needs_approval: boolean
  places: number | null
  hours: unknown
  reminders: number[] | null
  reminder_note: string | null
  host_membership_id: string | null
  needs_everyone: boolean
  archived_at: string | null
}

/** A price as it's typed, e.g. "45" or "45.50". */
const dollars = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0))

export default async function EditBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; hosts?: string; copied?: string; restored?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const [{ id }, { saved, hosts, copied, restored }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const supabase = await createClient()
  const { data: p } = await supabase.from('booking_pages').select('*').eq('id', id).eq('business_id', business.id).maybeSingle<Row>()
  if (!p) notFound()
  const canEdit = canAssignHosts(membership.role) || p.host_membership_id === membership.id
  if (p.archived_at) {
    return (
      <div className="grid max-w-2xl gap-6">
        <div>
          <Link href="/app/booking-pages" className="text-muted-foreground text-sm hover:underline">← Event types</Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight break-words">{p.title}</h1>
        </div>
        <Card>
          <CardContent className="grid justify-items-start gap-3">
            <p className="text-sm">This event type is archived, so nobody can book it. Restore it to change it or use it again.</p>
            {canEdit && <RestoreButton id={p.id} title={p.title} />}
          </CardContent>
        </Card>
      </div>
    )
  }

  const defaults: PageDefaults = {
    title: p.title,
    slug: p.slug,
    description: p.description ?? '',
    durationMinutes: p.duration_minutes,
    locationType: p.location_type,
    locationDetail: p.location_detail ?? '',
    minNoticeMinutes: p.min_notice_minutes,
    windowDays: p.window_days,
    bufferBeforeMinutes: p.buffer_before_minutes,
    bufferAfterMinutes: p.buffer_after_minutes,
    maxPerDay: String(p.max_per_day ?? ''),
    active: p.active,
    price: dollars(p.price_cents),
    lengths: parseLengths(p.lengths).map((o) => ({ minutes: String(o.minutes), price: dollars(o.priceCents) })),
    refundCutoffHours: p.refund_cutoff_hours,
    questions: parseQuestions(p.questions),
    askNotes: p.ask_notes,
    allowOthers: p.allow_others,
    needsApproval: p.needs_approval,
    places: String(p.places ?? ''),
    hours: p.hours === null ? null : parseWeeklyHours(p.hours),
    reminders: p.reminders ?? DEFAULT_REMINDERS,
    reminderNote: p.reminder_note ?? '',
  }
  const paymentsReady = Boolean(await paymentAccount(business.id))
  // A personal account has one host: its owner.
  const manager = canAssignHosts(membership.role) && business.kind !== 'personal'
  const hostChoice = manager
    ? { options: await coachOptions(business.id), mode: p.host_membership_id ? ('one' as const) : p.needs_everyone ? ('everyone' as const) : ('shared' as const), hostId: p.host_membership_id ?? '', pool: (await sharedHosts(business.id)).get(p.id) ?? [], businessName: business.name }
    : undefined
  const pageHostIds = await pageHosts({ id: p.id, hostMembershipId: p.host_membership_id })
  // When several people host together, one of them being connected is enough to make the link (D-095).
  const matters = (missing: string[]) => (p.needs_everyone && missing.length < pageHostIds.length ? [] : missing)
  // Zoom pages need every host to have Zoom connected, or their bookings get no link.
  const missingZoom = p.location_type === 'zoom' ? matters(await withoutZoom(pageHostIds)) : []
  // Google Meet links come from the host's Google Calendar.
  const [meet, zoom, plan, missingGoogle] = await Promise.all([
    meetForHost(user),
    zoomForHost(user.id),
    workspacePlan(business.id),
    p.location_type === 'google_meet' ? withoutGoogleCalendar(pageHostIds).then(matters) : [],
  ])
  const publicPath = bookingPath(business.slug, p.slug)
  const personal = business.kind === 'personal'

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <Link href="/app/booking-pages" className="text-muted-foreground text-sm hover:underline">← Event types</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{p.title}</h1>
          {canEdit && <PageMenu id={p.id} title={p.title} />}
        </div>
      </div>
      {saved && <Alert variant="success"><AlertDescription>Saved.</AlertDescription></Alert>}
      {copied && <Alert variant="success"><AlertDescription>Here’s your copy. It’s turned off, so change what you need, then turn it on at the bottom and save.</AlertDescription></Alert>}
      {restored && <Alert variant="success"><AlertDescription>Restored. It’s still turned off. Turn it on at the bottom and save when you’re ready for bookings.</AlertDescription></Alert>}
      {missingZoom.length > 0 && <Alert variant="warning"><AlertDescription>{missingZoom.join(', ')} {missingZoom.length === 1 ? 'hasn’t' : 'haven’t'} connected Zoom, so their bookings on this page won’t get a meeting link. They can connect it in Settings → Integrations.</AlertDescription></Alert>}
      {missingGoogle.length > 0 && (
        <Alert variant="warning"><AlertDescription>
          {personal
            ? <p>Google Calendar isn’t connected, so bookings won’t get a Google Meet link. <Link href="/app/settings/integrations" className="text-primary hover:underline">Connect it</Link>, or choose another place to meet.</p>
            : `${missingGoogle.join(', ')} ${missingGoogle.length === 1 ? 'hasn’t' : 'haven’t'} connected Google Calendar, so their bookings on this page won’t get a Google Meet link. They can connect it in Settings → Integrations.`}
        </AlertDescription></Alert>
      )}
      {hosts === 'failed' && <Alert variant="destructive"><AlertDescription>The event type was created but its group of hosts couldn’t be saved, so it’s turned off. Choose them again and save.</AlertDescription></Alert>}
      <Card className="py-4">
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-xs">schedulefa.st{publicPath}</span>
            <CopyButton text={`${siteUrl}${publicPath}`} />
            {p.active && <Button asChild variant="outline" size="sm"><a href={publicPath} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>}
          </div>
          {p.active && <EmbedCode code={embedCode(siteUrl, business.slug, p.slug, p.title)} link={`schedulefa.st${publicPath}`} />}
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <BookingPageForm key={p.slug} action={updateBookingPage.bind(null, p.id)} defaults={defaults} usualHours={await usualHours(user.id, membership.id)} businessSlug={business.slug} submitLabel="Save changes" paymentsReady={paymentsReady} hostChoice={hostChoice} zoomAvailable={zoom.available} meetAvailable={meet.available} connectGoogle={!hostChoice && !meet.connected} upgradeTo={plan.plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name} />
        </CardContent>
      </Card>
    </div>
  )
}
