import type { Metadata } from 'next'
import Link from 'next/link'
import { ChartColumn } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { analyticsFor } from '@/lib/booking/analytics'
import { RANGES, aheadText, byHour, byWeekday, comparedText, hoursText, overTime, periodFor, rangeFrom, shareText, topTypes, whoseBookings, type Range } from '@/lib/booking/analytics-view'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import { siteUrl } from '@/lib/env'
import { canAssignHosts, canManageTeam } from '@/lib/roles'
import { PLAN_PATH } from '@/lib/settings-paths'
import { timeZoneLabel } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { requireWorkspace } from '@/lib/workspace'
import { coachOptions } from '../booking-pages/hosts'
import { ColumnChart } from './column-chart'
import { PersonPicker } from './person-picker'

export const metadata: Metadata = { title: 'Analytics' }

/** One number, what it is, and a line that says more about it. */
function Stat({ label, value, children, className }: { label: string; value: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('bg-card grid content-start gap-1 rounded-xl border p-4 shadow-xs sm:p-5', className)}>
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="grid gap-1">
        <span className="text-2xl font-semibold tracking-tight">{value}</span>
        {children && <span className="text-muted-foreground text-xs text-pretty">{children}</span>}
      </dd>
    </div>
  )
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; person?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const personal = business.kind === 'personal'
  const { limits } = await workspacePlan(business.id)
  if (!limits.analytics) {
    const owner = canManageTeam(membership.role)
    const plan = personal ? PRO.name : TEAM.name
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title="Analytics" />
        <Empty icon={ChartColumn} title={`See how people book ${personal ? 'you' : business.name}`} action={owner && <Button asChild><Link href={PLAN_PATH}>See {plan}</Link></Button>}>
          Analytics is part of {plan}. It shows how many bookings you get, which event types, days and times are popular, and how many are cancelled.{owner ? '' : ' Ask the business owner to upgrade.'}
        </Empty>
      </div>
    )
  }

  const params = await searchParams
  const range = rangeFrom(params.range)
  // Owners and administrators see everyone, or one person at a time. Everyone else sees the bookings they host.
  const seesAll = personal || canAssignHosts(membership.role)
  const people = !personal && seesAll ? await coachOptions(business.id) : []
  const person = whoseBookings({ personal, managesHosts: seesAll, membershipId: membership.id, asked: params.person, people })
  const chosen = people.find((p) => p.id === person)
  const period = periodFor(range, new Date(), business.timezone)
  const a = await analyticsFor({ businessId: business.id, person, period, timeZone: business.timezone })

  const href = (r: Range, who = chosen?.id) => {
    const q = new URLSearchParams({ ...(r === '30d' ? {} : { range: r }), ...(who ? { person: who } : {}) })
    return `/app/analytics${q.size ? `?${q}` : ''}`
  }
  const types = topTypes(a.types)
  const most = Math.max(1, ...types.map((t) => t.n))
  const compared = comparedText(a.made, a.before, range)
  const team = person === null && a.people.length > 1
  const whose = chosen ? chosen.name : seesAll ? null : 'you'

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Analytics">
        {personal ? 'How people book you.' : whose ? `How people book ${whose} at ${business.name}.` : `How people book ${business.name}.`}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <Segments label="How far back" items={(Object.keys(RANGES) as Range[]).map((r) => ({ label: RANGES[r].label, href: href(r), current: r === range }))} />
        {people.length > 1 && <PersonPicker current={chosen?.id ?? ''} choices={[{ id: '', name: 'Everyone', href: href(range, '') }, ...people.map((p) => ({ id: p.id, name: p.name, href: href(range, p.id) }))]} />}
      </div>

      {a.made === 0 ? (
        <Empty icon={ChartColumn} title={`No bookings in the ${RANGES[range].last}`} action={<CopyButton text={`${siteUrl}${bookingPath(business.slug)}`} />}>
          {a.before ? `There ${a.before === 1 ? 'was 1' : `were ${a.before}`} in ${RANGES[range].before}.` : 'Share your link. When someone books, it’s counted here.'}
        </Empty>
      ) : (
        <>
          <dl className={cn('grid grid-cols-2 gap-3', a.paidCents ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
            <Stat label="Bookings" value={a.made.toLocaleString('en-US')}>{compared ?? `Made in the ${RANGES[range].last}`}</Stat>
            <Stat label="Cancelled" value={a.cancelled.toLocaleString('en-US')}>
              {a.cancelled ? `${shareText(a.cancelled, a.made)} of bookings, ${a.cancelledByGuests === a.cancelled ? 'all by guests' : a.cancelledByGuests ? `${a.cancelledByGuests} by guests` : 'none by guests'}` : 'None of these bookings'}
            </Stat>
            <Stat label="Meeting time" value={hoursText(a.minutes)}>Without cancelled ones</Stat>
            <Stat label="Booked ahead" value={aheadText(a.aheadSeconds)}>How early people usually book</Stat>
            {a.paidCents > 0 && <Stat label="Paid by guests" value={formatCents(a.paidCents)} className="max-lg:col-span-2">After refunds, before Stripe’s fees</Stat>}
          </dl>

          <ColumnChart title="Bookings over time" description="Counted on the day people booked." heading={{ '30d': 'Day', '12w': 'Week', '12m': 'Month' }[range]} columns={overTime(range, period.buckets, a.days)} tall />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ColumnChart title="Popular days" description="When the meetings are." heading="Day" columns={byWeekday(a.weekdays)} />
            <ColumnChart title="Popular times" description={`When they start, in ${timeZoneLabel(business.timezone)}.`} heading="Time" columns={byHour(a.hours)} />
          </div>

          <Card>
            <CardHeader><CardTitle role="heading" aria-level={2}>Popular event types</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid grid-cols-1 gap-3.5">
                {types.map((t) => (
                  <li key={`${t.title}${t.rest ?? ''}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.5rem]">
                    <span className={cn('break-words', t.rest && 'text-muted-foreground')}>{t.title}</span>
                    <span aria-hidden="true" className="max-sm:order-last max-sm:col-span-2"><span className={cn('block h-2 rounded-r-[4px]', t.rest ? 'bg-muted-foreground/40' : 'bg-primary')} style={{ width: `${(t.n / most) * 100}%` }} /></span>
                    <span className="text-right font-medium tabular-nums">{t.n.toLocaleString('en-US')}<span className="sr-only"> bookings</span></span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {team && (
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>By person</CardTitle>
                <CardDescription>A meeting hosted by several people counts for each of them.</CardDescription>
              </CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b"><th scope="col" className="pb-2 text-left font-normal">Name</th><th scope="col" className="pb-2 pl-3 text-right font-normal">Bookings</th><th scope="col" className="pb-2 pl-3 text-right font-normal">Cancelled</th><th scope="col" className="pb-2 pl-3 text-right font-normal max-sm:hidden">Meeting time</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {a.people.map((p) => (
                      <tr key={p.id}>
                        <th scope="row" className="py-3 text-left font-medium break-words">{people.some((o) => o.id === p.id) ? <Link href={href(range, p.id)} className="hover:text-primary hover:underline">{p.name}</Link> : p.name}{!p.active && <span className="text-muted-foreground font-normal"> (left)</span>}</th>
                        <td className="py-3 pl-3 text-right tabular-nums">{p.n.toLocaleString('en-US')}</td>
                        <td className="py-3 pl-3 text-right tabular-nums">{p.cancelled.toLocaleString('en-US')}</td>
                        <td className="py-3 pl-3 text-right tabular-nums max-sm:hidden">{hoursText(p.minutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
