import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus, ChevronRight, Plus } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { Fold, Folds } from '@/components/ui/fold'
import { PageHeader } from '@/components/ui/page-header'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { bookedWith, clientLinksFor, clientLinkUrl } from '@/lib/booking/client-links'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { openTimesText, parseOpenTimes } from '@/lib/booking/open-times'
import { formatCents } from '@/lib/booking/policy'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { linksHostedBy } from '../client-links/access'
import { hostLabels } from '../hosts'
import { EventTypeTabs } from '../tabs'
import { OneOffMenu, TurnOnAgain } from './menu'
import { myZone } from './zone'

export const metadata: Metadata = { title: 'One-off meetings' }

/** Booked ones stay in the list, folded, up to this many. */
const MOST_BOOKED = 50

/** Links for a single meeting (D-167): the ones waiting for someone, then the ones that are booked. */
export default async function OneOffsPage({ searchParams }: { searchParams: Promise<{ made?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const [{ made }, plan, links, hostLabel, zone] = await Promise.all([searchParams, workspacePlan(business.id), clientLinksFor(business.id, linksHostedBy(membership), true), hostLabels(business.id, membership.id), myZone(user.id, business.timezone)])
  const booked = await bookedWith(links.map((l) => l.id))
  const waiting = links.filter((l) => !booked.has(l.id) && !l.endedAt)
  const done = links.filter((l) => booked.has(l.id)).slice(0, MOST_BOOKED)
  const off = links.filter((l) => !booked.has(l.id) && l.endedAt)
  const isNew = waiting.find((l) => l.id === made)
  const newUrl = isNew && clientLinkUrl(isNew.id)
  const { oneOffs } = plan.limits
  const add = oneOffs && <Button asChild><Link href="/app/booking-pages/one-off/new"><Plus aria-hidden="true" /> New one-off</Link></Button>
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="One-off meetings" actions={waiting.length > 0 && add}>A link for a single meeting. It stops working once someone books it.</PageHeader>
      <EventTypeTabs current="one-off" team={canAssignHosts(membership.role) && !personal && plan.plan === 'team'} />
      {isNew && newUrl && (
        <Alert variant="success">
          <AlertDescription>
            <p>“{isNew.title}” is ready. Copy its link and send it to whoever you’re meeting.</p>
            <div className="mt-1.5"><CopyButton text={newUrl} describe={`Copy the link for ${isNew.title}`} /></div>
          </AlertDescription>
        </Alert>
      )}
      {!oneOffs && (
        <UpgradeNotice title={`One-off meetings are part of ${personal ? PRO.name : TEAM.name}`} owner={membership.role === 'owner'} personal={personal}>
          {`Pick a few times, send one link, and it’s gone once it’s booked. ${personal ? `Pro is ${formatCents(PRO.cents)}, once.` : `Team is ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`}`}
        </UpgradeNotice>
      )}
      {waiting.length === 0 ? (oneOffs || links.length > 0) && (
        <Empty icon={CalendarPlus} title={links.length ? 'Nothing waiting to be booked' : 'No one-off meetings yet'} action={add}>
          For an interview, a second call, or anything you’d only offer once. Pick the length, who’s in it and a few times, then send the link.
        </Empty>
      ) : (
        <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
          {waiting.map((l) => {
            const url = clientLinkUrl(l.id)
            const host = personal ? null : hostLabel({ id: l.page.id, hostId: l.page.hostMembershipId, together: l.page.needsEveryone })
            const hosted = l.page.active && host !== 'Nobody chosen'
            const times = parseOpenTimes(l.page.openTimes)
            const passed = times !== null && times.every((t) => t.end <= new Date())
            const options = lengthOptions(l.page)
            return (
              <li key={l.id} className="has-[h2_a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-start gap-x-3.5 px-4 py-4 transition-colors first:rounded-t-xl last:rounded-b-xl has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset sm:px-5 @2xl:items-center">
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="min-w-0 text-sm font-semibold break-words"><Link href={`/app/booking-pages/one-off/${l.id}`} aria-label={`Edit ${l.title}`} className="outline-none after:absolute after:inset-0">{l.title}</Link></h2>
                      {!hosted ? <StatusBadge tone="warning">Nobody can host it, so it can’t be booked</StatusBadge>
                        : passed && <StatusBadge tone="warning">Its times have passed</StatusBadge>}
                    </div>
                    <Dots>{[lengthText(options, 'min'), priceText(options), host && (host === 'You' ? 'Hosted by you' : host)]}</Dots>
                    {!passed && <Dots>{[times ? openTimesText(times, zone) : `${host === null || host === 'You' ? 'Your' : 'The host’s'} usual hours`]}</Dots>}
                  </div>
                  {url && <div className="relative z-1 justify-self-start"><CopyButton text={url} describe={`Copy the link for ${l.title}`} /></div>}
                </div>
                <div className="relative z-1 -mr-2 flex max-w-44 shrink-0 flex-wrap justify-end text-right"><OneOffMenu id={l.id} title={l.title} /></div>
                <ChevronRight className="text-muted-foreground/70 size-4 shrink-0 @max-2xl:mt-2" aria-hidden="true" />
              </li>
            )
          })}
        </ul>
      )}
      {(done.length > 0 || off.length > 0) && (
        <Folds>
          {done.length > 0 && (
            <Fold title="Booked" summary={`${done.length} ${done.length === 1 ? 'meeting' : 'meetings'}`}>
              <ul className="-my-3 divide-y">
                {done.map((l) => {
                  const b = booked.get(l.id)!
                  return (
                    <li key={l.id} className="grid gap-0.5 py-3">
                      <p className="text-sm font-medium break-words"><Link href={`/app/bookings/${b.id}`} className="hover:underline">{l.title} with {b.guest}</Link></p>
                      <Dots>{[day.format(b.start), b.status === 'requested' && 'Waiting for an answer', b.status === 'pending_payment' && 'Being paid for']}</Dots>
                    </li>
                  )
                })}
              </ul>
            </Fold>
          )}
          {off.length > 0 && (
            <Fold title="Turned off" summary={`${off.length} ${off.length === 1 ? 'link' : 'links'}`}>
              <ul className="-my-3 divide-y">
                {off.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="text-sm font-medium break-words"><Link href={`/app/booking-pages/one-off/${l.id}`} className="hover:underline">{l.title}</Link></p>
                      <Dots>{[lengthText(lengthOptions(l.page), 'min')]}</Dots>
                    </div>
                    <TurnOnAgain id={l.id} title={l.title} />
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </Folds>
      )}
    </div>
  )
}
