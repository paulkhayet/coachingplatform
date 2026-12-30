import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Plus, Ticket } from 'lucide-react'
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
import { clientLinksFor, clientLinkUrl, isOver, lastDayOf, type ClientLink } from '@/lib/booking/client-links'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/policy'
import { leftText, sessionsText } from '@/lib/booking/sessions-left'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { hostLabels } from '../hosts'
import { EventTypeTabs } from '../tabs'
import { linksHostedBy } from './access'
import { ClientLinkMenu, TurnOnAgain } from './link-actions'

export const metadata: Metadata = { title: 'Client links' }

const Details = ({ link }: { link: ClientLink }) => {
  const options = lengthOptions(link.page)
  const price = priceText(options)
  return <Dots>{[link.title, lengthText(options, 'min'), price && `${price} each`]}</Dots>
}

/** Private links, each for one client (D-137). */
export default async function ClientLinksPage({ searchParams }: { searchParams: Promise<{ made?: string; email?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const [{ made, email }, plan, links, hostLabel] = await Promise.all([searchParams, workspacePlan(business.id), clientLinksFor(business.id, linksHostedBy(membership)), hostLabels(business.id, membership.id)])
  const inUse = links.filter((l) => !l.endedAt)
  const off = links.filter((l) => l.endedAt)
  const isNew = inUse.find((l) => l.id === made)
  const newUrl = isNew && clientLinkUrl(isNew.id)
  const add = plan.limits.clientLinks && <Button asChild><Link href="/app/booking-pages/client-links/new"><Plus aria-hidden="true" /> New client link</Link></Button>

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Client links" actions={inUse.length > 0 && add}>
        A private link for one client, with its own settings and number of sessions.
      </PageHeader>
      <EventTypeTabs current="links" team={canAssignHosts(membership.role) && !personal && plan.plan === 'team'} />
      {isNew && newUrl && (
        <Alert variant={email === 'failed' ? 'warning' : 'success'}>
          <AlertDescription>
            <p>{isNew.guestName}’s link is ready.{email === 'sent' ? ` We’ve emailed it to ${isNew.guestEmail}.` : email === 'failed' ? ' We couldn’t email it, so copy it and send it yourself.' : ' Copy it and send it to them.'}</p>
            <div className="mt-1.5"><CopyButton text={newUrl} describe={`Copy the link for ${isNew.guestName}`} /></div>
          </AlertDescription>
        </Alert>
      )}
      {!plan.limits.clientLinks && (
        <UpgradeNotice title={`Client links are part of ${personal ? PRO.name : TEAM.name}`} owner={membership.role === 'owner'} personal={personal}>
          {personal ? `Sell 8 sessions, send one link, and let your client book all 8. Pro is ${formatCents(PRO.cents)}, once.` : `Sell 8 sessions, send one link, and let your client book all 8. Team is ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`}
        </UpgradeNotice>
      )}
      {inUse.length === 0 ? (plan.limits.clientLinks || links.length > 0) && (
        <Empty icon={Ticket} title={links.length ? 'No client links in use' : 'No client links yet'} action={add}>
          Signed a client for 8 sessions? Make a link that books exactly 8, set up the way you’ve agreed. They pick the times, and you both see how many are left.
        </Empty>
      ) : (
        <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
          {inUse.map((l) => {
            const url = clientLinkUrl(l.id)
            const host = personal ? null : hostLabel({ id: l.page.id, hostId: l.page.hostMembershipId, together: l.page.needsEveryone })
            const hosted = l.page.active && host !== 'Nobody chosen'
            const over = isOver(l)
            const lastDay = lastDayOf(l)
            return (
              <li key={l.id} className="has-[h2_a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-start gap-x-3.5 px-4 py-4 transition-colors first:rounded-t-xl last:rounded-b-xl has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset sm:px-5 @2xl:items-center">
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="min-w-0 text-sm font-semibold break-words"><Link href={`/app/booking-pages/client-links/${l.id}`} aria-label={`Edit the link for ${l.guestName}`} className="outline-none after:absolute after:inset-0">{l.guestName}</Link></h2>
                      {over ? <StatusBadge tone="warning">Its last day has passed, so they can’t book</StatusBadge>
                        : !hosted && <StatusBadge tone="warning">Nobody can host it, so they can’t book</StatusBadge>}
                    </div>
                    <Details link={l} />
                    <Dots>{[l.guestEmail, host && (host === 'You' ? 'Hosted by you' : host), lastDay && !over && `Until ${lastDay}`]}</Dots>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 justify-self-start">
                    <p className="text-sm font-medium tabular-nums">{leftText(l)}</p>
                    {url && <div className="relative z-1"><CopyButton text={url} describe={`Copy the link for ${l.guestName}`} /></div>}
                  </div>
                </div>
                <div className="relative z-1 -mr-2 flex max-w-44 shrink-0 flex-wrap justify-end text-right">
                  <ClientLinkMenu id={l.id} name={l.guestName} email={l.guestEmail} canEmail={hosted && !over && l.left !== 0} />
                </div>
                <ChevronRight className="text-muted-foreground/70 size-4 shrink-0 @max-2xl:mt-2" aria-hidden="true" />
              </li>
            )
          })}
        </ul>
      )}
      {off.length > 0 && (
        <Folds>
          <Fold title="Turned off" summary={`${off.length} ${off.length === 1 ? 'link' : 'links'}`}>
            <ul className="-my-3 divide-y">
              {off.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium break-words"><Link href={`/app/booking-pages/client-links/${l.id}`} className="hover:underline">{l.guestName}</Link></p>
                    <Dots>{[l.title, l.guestEmail, l.total === null ? `${sessionsText(l.used)} booked` : `${l.used} of ${l.total} booked`]}</Dots>
                  </div>
                  <TurnOnAgain id={l.id} name={l.guestName} />
                </li>
              ))}
            </ul>
          </Fold>
        </Folds>
      )}
    </div>
  )
}
