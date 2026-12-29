import type { Metadata } from 'next'
import Link from 'next/link'
import { ChartColumn, Download } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'
import { PRO, TEAM } from '@/lib/billing/plans'
import { analyticsFor } from '@/lib/booking/analytics'
import { RANGES, aheadText, byHour, byWeekday, comparedText, countText, countedSince, hoursText, lengthName, overTime, rateText, shareText, topFew, visitsCompare, type Range, type Ranked } from '@/lib/booking/analytics-view'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import { sourceName } from '@/lib/booking/visit-source'
import { siteUrl } from '@/lib/env'
import { canManageTeam } from '@/lib/roles'
import { PLAN_PATH } from '@/lib/settings-paths'
import { timeZoneLabel } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { ColumnChart } from './column-chart'
import { Picker } from './picker'
import { analyticsScope, type AnalyticsQuery } from './scope'

export const metadata: Metadata = { title: 'Analytics' }

const number = (n: number) => n.toLocaleString('en-US')

/** One number, what it is, and a line that says more about it. */
function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="bg-card grid content-start gap-1 rounded-xl border p-4 shadow-xs sm:p-5">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="grid gap-1">
        <span className="text-2xl font-semibold tracking-tight">{value}</span>
        {children && <span className="text-muted-foreground text-xs text-pretty">{children}</span>}
      </dd>
    </div>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

const BarLine = ({ of, most, muted }: { of: number; most: number; muted?: boolean }) => (
  <span aria-hidden="true" className="block h-2"><span className={cn('block h-full rounded-r-[4px]', muted ? 'bg-muted-foreground/40' : 'bg-primary')} style={{ width: `${(of / Math.max(1, most)) * 100}%` }} /></span>
)

/** The most used or most booked, each with a bar for how it compares, and its numbers beside it. */
function RankedTable({ rows, heading, numbers, most = 6 }: { rows: Ranked[]; heading: string; numbers: { name: string; of: (r: Ranked) => string }[]; /** How many rows, counting the last one that adds up the rest. */ most?: number }) {
  const shown = topFew(rows, most)
  const longest = Math.max(...shown.map((r) => r.n))
  return (
    <table className="w-full text-sm">
      <thead className="text-muted-foreground">
        <tr className="border-b"><th scope="col" className="w-full pb-2 text-left font-normal">{heading}</th>{numbers.map((n) => <th key={n.name} scope="col" className="pb-2 pl-4 text-right font-normal whitespace-nowrap">{n.name}</th>)}</tr>
      </thead>
      <tbody>
        {shown.map((r) => (
          <tr key={`${r.title}${r.rest ?? ''}`}>
            <th scope="row" className={cn('py-2.5 text-left font-normal', r.rest && 'text-muted-foreground')}><span className="mb-1.5 block break-words">{r.title}</span><BarLine of={r.n} most={longest} muted={r.rest} /></th>
            {numbers.map((n) => <td key={n.name} className="py-2.5 pl-4 text-right align-top font-medium tabular-nums">{n.of(r)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<AnalyticsQuery> }) {
  const { business, membership, personal, allowed } = await analyticsScope(await searchParams)
  if (!allowed) {
    const owner = canManageTeam(membership.role)
    const plan = personal ? PRO.name : TEAM.name
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title="Analytics" />
        <Empty icon={ChartColumn} title={`See how people book ${personal ? 'you' : business.name}`} action={owner && <Button asChild><Link href={PLAN_PATH}>See {plan}</Link></Button>}>
          Analytics is part of {plan}. It shows how many people visit your booking pages, how many of them book, where they come from, and which event types, days and times are popular.{owner ? '' : ' Ask the business owner to upgrade.'}
        </Empty>
      </div>
    )
  }

  const { seesAll, people, types, type, range, chosen, search } = allowed
  const { period, person, timeZone } = search
  const a = await analyticsFor(search)
  const v = a.visitors

  const query = (change: { range?: Range; person?: string; type?: string } = {}) => {
    const want = { range, person: chosen?.id ?? '', type: type?.id ?? '', ...change }
    const q = new URLSearchParams(Object.entries(want).filter(([k, value]) => value && !(k === 'range' && value === '30d')))
    return q.size ? `?${q}` : ''
  }
  const href = (change: Parameters<typeof query>[0]) => `/app/analytics${query(change)}`
  const over = { '30d': 'Day', '12w': 'Week', '12m': 'Month' }[range]
  const whose = chosen ? chosen.name : seesAll ? null : 'you'
  const since = countedSince(period)
  const showsTypes = a.types.length > 0 && !type
  const showsLengths = a.lengths.length > 1

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Analytics">
        {personal ? 'How people book you.' : whose ? `How people book ${whose} at ${business.name}.` : `How people book ${business.name}.`}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <Segments label="How far back" items={(Object.keys(RANGES) as Range[]).map((r) => ({ label: RANGES[r].label, href: href({ range: r }), current: r === range }))} />
        {/* On a phone these share the second row. */}
        <div className="flex w-full items-center gap-3 empty:hidden sm:contents">
          {types.length > 1 && <Picker label="Which event type" current={type?.id ?? ''} choices={[{ id: '', name: 'All event types', href: href({ type: '' }) }, ...types.map((t) => ({ id: t.id, name: t.title, href: href({ type: t.id }) }))]} />}
          {people.length > 1 && <Picker label="Whose bookings" current={chosen?.id ?? ''} choices={[{ id: '', name: 'Everyone', href: href({ person: '' }) }, ...people.map((p) => ({ id: p.id, name: p.name, href: href({ person: p.id }) }))]} />}
          {(a.made > 0 || v.n > 0) && <Button asChild variant="outline" className="ml-auto"><a href={`/app/analytics/export${query()}`} download><Download /> <span className="max-sm:sr-only">Download</span></a></Button>}
        </div>
      </div>

      {a.made === 0 && v.n === 0 ? (
        <Empty icon={ChartColumn} title={`No visitors or bookings in the ${RANGES[range].last}`} action={<CopyButton text={`${siteUrl}${bookingPath(business.slug)}`} />}>
          {a.before ? `There ${a.before === 1 ? 'was 1 booking' : `were ${a.before} bookings`} in ${RANGES[range].before}.` : 'Share your link. When someone opens it or books, it’s counted here.'}
        </Empty>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visitors" value={number(v.n)}>{(visitsCompare(period) && comparedText(v.n, v.before, range)) || 'People who opened a booking page'}</Stat>
            <Stat label="Booking rate" value={rateText(v.booked, v.n)}>{v.n ? `${number(v.booked)} of ${countText(v.n, 'visitor')} booked` : 'No visitors yet'}</Stat>
            <Stat label="Bookings" value={number(a.made)}>{comparedText(a.made, a.before, range) ?? `Made in the ${RANGES[range].last}`}</Stat>
            <Stat label="Cancelled" value={number(a.cancelled)}>
              {a.cancelled ? `${shareText(a.cancelled, a.made)} of bookings, ${a.cancelledByGuests === a.cancelled ? 'all by guests' : a.cancelledByGuests ? `${a.cancelledByGuests} by guests` : 'none by guests'}` : a.made ? 'None of these bookings' : 'No bookings yet'}
            </Stat>
          </dl>
          {since && <p className="text-muted-foreground -mt-2 text-xs">{since}</p>}

          <ColumnChart title="Over time" heading={over} tall series={[
            { name: 'Bookings', one: 'booking', description: 'Bookings, on the day they were made.', columns: overTime(range, period.buckets, a.days) },
            { name: 'Visitors', one: 'visitor', description: 'People who opened a booking page.', columns: overTime(range, period.buckets, a.visitDays.map((d) => ({ ...d, cancelled: 0 }))) },
          ]} />

          <div className={cn('grid grid-cols-1 items-start gap-6', v.n > 0 && 'lg:grid-cols-2')}>
            <div className="grid grid-cols-1 gap-6">
              {v.n > 0 && (
                <Section title="From visit to booking" description={person ? `For event types ${chosen ? `${chosen.name} hosts` : 'you host'}, including ones shared with others.` : 'How far visitors get.'}>
                  <ol className="grid grid-cols-1 gap-4 text-sm">
                    {[{ name: 'Opened a booking page', n: v.n }, { name: 'Chose a time', n: v.chose }, { name: 'Booked', n: v.booked }].map((s, i) => (
                      <li key={s.name} className="grid grid-cols-1 gap-1.5">
                        <span className="flex items-baseline justify-between gap-4"><span>{s.name}</span><span className="font-medium tabular-nums">{number(s.n)}{i > 0 && <span className="text-muted-foreground font-normal"> · {shareText(s.n, v.n)}</span>}</span></span>
                        <BarLine of={s.n} most={v.n} />
                      </li>
                    ))}
                  </ol>
                  <p className="text-muted-foreground mt-5 text-xs text-pretty">Each person counts once a day. Your own visits while signed in, and bookings you add yourself, aren’t part of this.</p>
                </Section>
              )}
              {a.made > 0 && (
                <Section title="More about these bookings">
                  <dl className="divide-y text-sm">
                    {[
                      { name: 'Completed', value: number(a.completed), note: a.upcoming ? `${number(a.upcoming)} still to come` : '' },
                      { name: 'Moved to another time', value: number(a.moved), note: a.moved ? `${shareText(a.moved, a.made)} of bookings` : '' },
                      { name: 'Meeting time', value: hoursText(a.minutes), note: 'without cancelled ones' },
                      { name: 'Booked ahead', value: aheadText(a.aheadSeconds), note: 'usually' },
                      ...(a.paidCents ? [{ name: 'Paid by guests', value: formatCents(a.paidCents), note: 'after refunds, before Stripe’s fees' }] : []),
                    ].map((r) => (
                      <div key={r.name} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                        <dt className="text-muted-foreground">{r.name}</dt>
                        <dd className="text-right"><span className="font-medium">{r.value}</span>{r.note && <span className="text-muted-foreground block text-xs">{r.note}</span>}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
              )}
            </div>
            {v.n > 0 && (
              <Section title="Where visitors come from" description="The website or campaign that sent them.">
                <RankedTable heading="From" rows={a.sources.map((s) => ({ title: sourceName(s.source), n: s.n, visitors: s.n, booked: s.booked }))} most={8}
                  numbers={[{ name: 'Visitors', of: (r) => number(r.visitors) }, { name: 'Booked', of: (r) => rateText(r.booked, r.visitors) }]} />
                <p className="text-muted-foreground mt-3 text-xs text-pretty">To see how a campaign does, add <span className="text-foreground break-words">?utm_source=newsletter</span> to the end of your link, with your own name for it.</p>
              </Section>
            )}
          </div>

          {a.made > 0 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <ColumnChart title="Popular days" heading="Day" series={[{ name: 'Bookings', one: 'booking', description: 'When the meetings are.', columns: byWeekday(a.weekdays) }]} />
              <ColumnChart title="Popular times" heading="Time" series={[{ name: 'Bookings', one: 'booking', description: `When they start, in ${timeZoneLabel(timeZone)}.`, columns: byHour(a.hours) }]} />
            </div>
          )}

          {(showsTypes || showsLengths) && <div className={cn('grid grid-cols-1 items-start gap-6', showsTypes && showsLengths && 'lg:grid-cols-3')}>
            {showsTypes && (
              <div className={cn(showsLengths && 'lg:col-span-2')}>
                <Section title="Popular event types">
                  <RankedTable heading="Event type" rows={a.types} numbers={[{ name: 'Visitors', of: (r) => number(r.visitors) }, { name: 'Bookings', of: (r) => number(r.n) }, { name: 'Rate', of: (r) => rateText(r.booked, r.visitors) }]} />
                </Section>
              </div>
            )}
            {showsLengths && (
              <Section title="Popular lengths">
                <RankedTable heading="Length" rows={a.lengths.map((l) => ({ title: lengthName(l.minutes), n: l.n, visitors: 0, booked: 0 }))} numbers={[{ name: 'Bookings', of: (r) => number(r.n) }]} />
              </Section>
            )}
          </div>}

          {person === null && a.made > 0 && a.people.length > 1 && (
            <Section title="By person" description="A meeting hosted by several people counts for each of them.">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b"><th scope="col" className="pb-2 text-left font-normal">Name</th><th scope="col" className="pb-2 pl-3 text-right font-normal">Bookings</th><th scope="col" className="pb-2 pl-3 text-right font-normal">Cancelled</th><th scope="col" className="pb-2 pl-3 text-right font-normal max-sm:hidden">Meeting time</th></tr>
                </thead>
                <tbody className="divide-y">
                  {a.people.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="py-3 text-left font-medium break-words">{people.some((o) => o.id === p.id) ? <Link href={href({ person: p.id })} className="hover:text-primary hover:underline">{p.name}</Link> : p.name}{!p.active && <span className="text-muted-foreground font-normal"> (left)</span>}</th>
                      <td className="py-3 pl-3 text-right tabular-nums">{number(p.n)}</td>
                      <td className="py-3 pl-3 text-right tabular-nums">{number(p.cancelled)}</td>
                      <td className="py-3 pl-3 text-right tabular-nums max-sm:hidden">{hoursText(p.minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}
        </>
      )}
    </div>
  )
}
