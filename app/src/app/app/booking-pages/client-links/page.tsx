import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus, Ticket } from 'lucide-react'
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
import { clientLinksFor, clientLinkUrl, type ClientLink } from '@/lib/booking/client-links'
import { formatCents } from '@/lib/booking/policy'
import { leftText } from '@/lib/booking/sessions-left'
import { requireWorkspace } from '@/lib/workspace'
import { EventTypeTabs } from '../tabs'
import { canBeLinked, clientLinkTypes } from './access'
import { ClientLinkMenu, TurnOnAgain } from './link-actions'

export const metadata: Metadata = { title: 'Client links' }

const what = (l: ClientLink) => `${l.title}, ${l.minutes ?? l.pageMinutes} min`

/** Links with a set number of sessions, each for one client (D-137). */
export default async function ClientLinksPage({ searchParams }: { searchParams: Promise<{ made?: string; email?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const [{ made, email }, plan, types] = await Promise.all([searchParams, workspacePlan(business.id), clientLinkTypes(business.id, membership)])
  const links = await clientLinksFor(business.id, types.map((t) => t.id))
  const bookable = new Set(types.filter(canBeLinked).map((t) => t.id))
  const inUse = links.filter((l) => !l.endedAt)
  const off = links.filter((l) => l.endedAt)
  const isNew = inUse.find((l) => l.id === made)
  const newUrl = isNew && clientLinkUrl(isNew.id)
  const personal = business.kind === 'personal'
  const add = plan.limits.clientLinks && <Button asChild><Link href="/app/booking-pages/client-links/new"><Plus aria-hidden="true" /> New client link</Link></Button>

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Client links" actions={inUse.length > 0 && add}>
        A private link for one client, good for a set number of sessions.
      </PageHeader>
      <EventTypeTabs current="links" />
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
          Signed a client for 8 sessions? Make a link that books exactly 8. They pick the times, and you both see how many are left.
        </Empty>
      ) : (
        <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
          {inUse.map((l) => {
            const url = clientLinkUrl(l.id)
            const works = bookable.has(l.pageId)
            return (
              <li key={l.id} className="flex items-start gap-x-3.5 px-4 py-4 sm:px-5 @2xl:items-center">
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="min-w-0 text-sm font-semibold break-words">{l.guestName}</h2>
                      {!works && <StatusBadge tone="warning">{l.pageActive ? 'It’s a group event now, so they can’t book it' : 'The event type is off, so they can’t book it'}</StatusBadge>}
                    </div>
                    <Dots>{[l.guestEmail, what(l)]}</Dots>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 justify-self-start">
                    <p className="text-sm font-medium tabular-nums">{leftText(l)}</p>
                    {url && <CopyButton text={url} describe={`Copy the link for ${l.guestName}`} />}
                  </div>
                </div>
                <div className="-mr-2 flex max-w-44 shrink-0 flex-wrap justify-end text-right">
                  <ClientLinkMenu id={l.id} name={l.guestName} email={l.guestEmail} total={l.total} used={l.used} canEmail={works && l.left > 0} />
                </div>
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
                    <p className="text-sm font-medium break-words">{l.guestName}</p>
                    <Dots>{[l.guestEmail, what(l), `${l.used} of ${l.total} booked`]}</Dots>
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
