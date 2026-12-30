import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Plus, Vote } from 'lucide-react'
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
import { formatCents } from '@/lib/booking/policy'
import { answersText, canText, tally } from '@/lib/booking/poll-votes'
import { pollsFor, pollUrl } from '@/lib/booking/polls'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { linksHostedBy } from '../client-links/access'
import { hostLabels } from '../hosts'
import { myZone } from '../one-off/zone'
import { EventTypeTabs } from '../tabs'

export const metadata: Metadata = { title: 'Polls' }

/** Booked ones stay in the list, folded, up to this many. */
const MOST_BOOKED = 50

/** Finding a time that suits several people (D-170): the polls people are answering, then the ones that are booked. */
export default async function PollsPage({ searchParams }: { searchParams: Promise<{ gone?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const [{ gone }, plan, all, hostLabel, zone] = await Promise.all([searchParams, workspacePlan(business.id), pollsFor(business.id, linksHostedBy(membership)), hostLabels(business.id, membership.id), myZone(user.id, business.timezone)])
  const allowed = plan.limits.polls
  const open = all.filter((p) => !p.booking)
  const booked = all.filter((p) => p.booking).slice(0, MOST_BOOKED)
  const add = allowed && <Button asChild><Link href="/app/booking-pages/polls/new"><Plus aria-hidden="true" /> New poll</Link></Button>
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const now = new Date().toISOString()

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Polls" actions={open.length > 0 && add}>Find a time that suits several people, then book it.</PageHeader>
      <EventTypeTabs current="polls" team={canAssignHosts(membership.role) && !personal && plan.plan === 'team'} />
      {gone && <Alert variant="success"><AlertDescription>The poll is gone, and its link no longer works.</AlertDescription></Alert>}
      {!allowed && (
        <UpgradeNotice title={`Meeting polls are part of ${personal ? PRO.name : TEAM.name}`} owner={membership.role === 'owner'} personal={personal}>
          {`Offer a few times, let everyone say which they can make, and book the best one. ${personal ? `Pro is ${formatCents(PRO.cents)}, once.` : `Team is ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`}`}
        </UpgradeNotice>
      )}
      {open.length === 0 ? (allowed || all.length > 0) && (
        <Empty icon={Vote} title={all.length ? 'No polls waiting' : 'No polls yet'} action={add}>
          For a meeting with several people. Pick the times you could do and send one link. Nobody needs an account to answer.
        </Empty>
      ) : (
        <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
          {open.map((p) => {
            const url = pollUrl(p.id)
            const host = personal ? null : hostLabel({ id: p.page.id, hostId: p.page.hostMembershipId, together: false })
            const left = p.times.filter((t) => t > now)
            const best = tally(p.times, p.votes, new Set(left)).find((t) => t.best)
            return (
              <li key={p.id} className="has-[h2_a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-start gap-x-3.5 px-4 py-4 transition-colors first:rounded-t-xl last:rounded-b-xl has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset sm:px-5 @2xl:items-center">
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="min-w-0 text-sm font-semibold break-words"><Link href={`/app/booking-pages/polls/${p.id}`} className="outline-none after:absolute after:inset-0">{p.page.title}</Link></h2>
                      {!p.page.active ? <StatusBadge tone="warning">Nobody can host it</StatusBadge> : !left.length && <StatusBadge tone="warning">Its times have passed</StatusBadge>}
                    </div>
                    <Dots>{[`${p.page.durationMinutes} min`, `${p.times.length} ${p.times.length === 1 ? 'time' : 'times'}`, answersText(p.votes.length), host && (host === 'You' ? 'Hosted by you' : host)]}</Dots>
                    {best && <Dots>{[`Best so far: ${day.format(new Date(best.start))}`, canText(best.can.length, p.votes.length)]}</Dots>}
                  </div>
                  {url && <div className="relative z-1 justify-self-start"><CopyButton text={url} describe={`Copy the link for ${p.page.title}`} /></div>}
                </div>
                <ChevronRight className="text-muted-foreground/70 size-4 shrink-0 @max-2xl:mt-2" aria-hidden="true" />
              </li>
            )
          })}
        </ul>
      )}
      {booked.length > 0 && (
        <Folds>
          <Fold title="Booked" summary={`${booked.length} ${booked.length === 1 ? 'poll' : 'polls'}`}>
            <ul className="-my-3 divide-y">
              {booked.map((p) => (
                <li key={p.id} className="grid gap-0.5 py-3">
                  <p className="text-sm font-medium break-words"><Link href={`/app/booking-pages/polls/${p.id}`} className="hover:underline">{p.page.title}</Link></p>
                  <Dots>{[day.format(p.booking!.startsAt), answersText(p.votes.length)]}</Dots>
                </li>
              ))}
            </ul>
          </Fold>
        </Folds>
      )}
    </div>
  )
}
