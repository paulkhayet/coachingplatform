import type { Metadata } from 'next'
import Link from 'next/link'
import { z } from 'zod'
import { bookableTypes } from '@/app/app/bookings/new/options'
import { ChoiceLinks } from '@/app/app/bookings/new/choices'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { clientLink, clientLinkUrl } from '@/lib/booking/client-links'
import { personKey } from '@/lib/booking/hosting'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import { clientLinkPage, findPublicPage, guestTimes, paymentAccount } from '@/lib/booking/server'
import { siteUrl } from '@/lib/env'
import { requireWorkspace } from '@/lib/workspace'
import { canRunLink } from '../client-links/access'
import { Times } from './times'

export const metadata: Metadata = { title: 'Times for an email' }

type Query = { type?: string; one?: string; length?: string; with?: string }

/** Picks a few open times to paste into an email, where each one is a link that books it (D-168). */
export default async function EmailTimesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { business, membership } = await requireWorkspace()
  const [query, { limits, personal }, types] = await Promise.all([searchParams, workspacePlan(business.id), bookableTypes(business.id, membership)])
  // A one-off has its own link (D-167). Its times stop working together, once one of them is booked.
  const link = query.one && z.uuid().safeParse(query.one).success ? await clientLink(query.one) : null
  const one = link?.oneOff && link.businessId === business.id && !link.endedAt && link.left !== 0 && canRunLink(membership, link) ? link : null
  const type = one ? undefined : types.find((t) => t.id === query.type) ?? (types.length === 1 ? types[0] : undefined)
  const pub = !limits.emailTimes ? null : one ? await clientLinkPage(one) : type ? await findPublicPage(business.slug, type.slug) : null
  const lengths = pub ? lengthOptions(pub.page) : []
  const length = lengths.find((o) => o.minutes === Number(query.length)) ?? lengths[0]
  const people = pub?.page.guestPicks && pub.hosts.length > 1 ? pub.hosts.map((h) => ({ id: h.id, name: h.name, key: personKey(h, pub.hosts) })) : []
  const person = people.find((p) => p.key === query.with)
  const url = !pub ? null : one ? clientLinkUrl(one.id) : `${siteUrl}${bookingPath(business.slug, pub.page.slug)}`
  // Guests can't pay, so they can't book it either.
  const cannotPay = Boolean(pub && length.priceCents !== null && !(await paymentAccount(business.id)))
  const times = pub && !cannotPay ? await guestTimes(pageForLength(pub.page, length), person?.id) : null
  const href = (o: Partial<Query>) => `/app/booking-pages/times?${new URLSearchParams(Object.entries({ one: one?.id, type: type?.id, length: lengths.length > 1 ? String(length?.minutes) : undefined, with: person?.key, ...o }).flatMap(([k, v]) => (v ? [[k, v]] : [])))}`
  const back = one ? { href: '/app/booking-pages/one-off', label: 'One-off meetings' } : { href: '/app/booking-pages', label: 'Event types' }

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="Times for an email" help="times-in-an-email" back={back}>Pick a few open times and paste them into an email. Each one is a link that books it.</PageHeader>
      {!limits.emailTimes ? (
        <UpgradeNotice title={`Times for an email are part of ${personal ? PRO.name : TEAM.name}`} owner={membership.role === 'owner'} personal={personal}>
          {`Save people a trip to your booking page. ${personal ? `Pro is ${formatCents(PRO.cents)}, once.` : `Team is ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`}`}
        </UpgradeNotice>
      ) : !one && types.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">There’s nothing to offer yet</CardTitle>
            <CardDescription>You need an event type that’s live and that you host.</CardDescription>
          </CardHeader>
          <CardContent><Button asChild variant="outline"><Link href="/app/booking-pages">Event types</Link></Button></CardContent>
        </Card>
      ) : (
        <>
          {(!one && types.length > 1 || lengths.length > 1 || people.length > 0) && (
            <Card>
              <CardContent className="grid grid-cols-1 gap-5">
                {!one && types.length > 1 && <ChoiceLinks label="Event type" options={types.map((t) => ({ label: t.label, href: href({ type: t.id, length: undefined, with: undefined }), current: t.id === type?.id }))} />}
                {lengths.length > 1 && <ChoiceLinks label="Length" options={lengths.map((o) => ({ label: `${o.minutes} minutes`, href: href({ length: String(o.minutes) }), current: o === length }))} />}
                {people.length > 0 && <ChoiceLinks label="Who they’ll meet" options={[{ label: 'Whoever’s free', href: href({ with: undefined }), current: !person }, ...people.map((p) => ({ label: p.name, href: href({ with: p.key }), current: p === person }))]} />}
              </CardContent>
            </Card>
          )}
          {(one || type) && !pub ? <Alert variant="warning"><AlertDescription>Nobody can host this right now, so there are no times to offer. Check who hosts it in <Link href={one ? `/app/booking-pages/one-off/${one.id}` : `/app/booking-pages/${type!.id}`} className="underline">its settings</Link>.</AlertDescription></Alert>
            : cannotPay ? <Alert variant="warning"><AlertDescription>This has a price, and payments aren’t set up, so nobody can book it yet. <Link href="/app/settings/payments" className="underline">Set up payments</Link> or make it free.</AlertDescription></Alert>
            : pub && url && times && (
              <Times
                key={href({})}
                starts={times.starts.map((s) => s.toISOString())}
                unavailable={times.calendarUnavailable}
                title={one || types.length === 1 ? pub.page.title : undefined}
                details={{ title: pub.page.title, about: [`${length.minutes} minutes`, person && `with ${person.name}`, length.priceCents !== null && formatCents(length.priceCents)].filter(Boolean).join(' · '), url, minutes: lengths.length > 1 ? length.minutes : undefined, person: person?.key }}
              />
            )}
        </>
      )}
    </div>
  )
}
