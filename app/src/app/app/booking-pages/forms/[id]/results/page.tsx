import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, ChartColumn, Download } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'
import { countText, RANGES, rateText, shareText, type Range } from '@/lib/booking/analytics-view'
import { bookingPath } from '@/lib/booking/links'
import { formatAnswer } from '@/lib/booking/questions'
import { answersOf, resultsOf, type Went } from '@/lib/booking/routing-results'
import { siteUrl } from '@/lib/env'
import { BarLine, number, Section, Stat } from '../../../../analytics/parts'
import { FormTabs } from '../tabs'
import { resultsScope } from './scope'

export const metadata: Metadata = { title: 'Form results' }

const LATEST = 20

/** How a routing form is doing (D-166): how far people get, and where each answer sends them. */
export default async function FormResultsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  const [{ id }, { range: asked }] = await Promise.all([params, searchParams])
  const scope = await resultsScope(id, asked)
  if (!scope) notFound()
  const { business, form, range, period } = scope
  const [r, latest] = await Promise.all([resultsOf(form, period), answersOf(id, period, LATEST + 1)])
  const path = bookingPath(business.slug, form.slug)
  const day = new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const query = range === '30d' ? '' : `?range=${range}`
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={form.name} back={{ href: '/app/booking-pages/forms', label: 'Routing forms' }} />
      <div className="flex flex-wrap items-center gap-3">
        <FormTabs id={id} current="results" />
        <Segments label="How far back" items={(Object.keys(RANGES) as Range[]).map((x) => ({ label: RANGES[x].label, href: `/app/booking-pages/forms/${id}/results${x === '30d' ? '' : `?range=${x}`}`, current: x === range }))} />
        {latest.length > 0 && <Button asChild variant="outline" className="ml-auto"><a href={`/app/booking-pages/forms/${id}/results/export${query}`} download><Download /> <span className="max-sm:sr-only">Download</span></a></Button>}
      </div>
      {r.started === 0 && latest.length === 0 ? (
        <Empty icon={ChartColumn} title={`Nobody has answered in the ${RANGES[range].last}`} action={<CopyButton text={`${siteUrl}${path}`} />}>Share the form’s link. When someone starts answering, it’s counted here.</Empty>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Started" value={number(r.started)}>People who began answering</Stat>
            <Stat label="Finished" value={number(r.finished)}>{r.started ? `${shareText(r.finished, r.started)} of people who started` : 'Nobody yet'}</Stat>
            <Stat label="Booked" value={number(r.booked)}>{r.finished ? `${shareText(r.booked, r.finished)} of people who finished` : 'Nobody yet'}</Stat>
          </dl>
          <p className="text-muted-foreground -mt-2 text-xs">Each person counts once a day. Your team’s own tries while signed in aren’t counted.</p>
          {r.finished > 0 && (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
              <Section title="Where guests went" description="What decided it, and how many of them booked.">
                <Splits most={Math.max(...r.rules.map((x) => x.n))} rows={r.rules.filter((x) => x.n > 0 || x.rule !== null).map((x) => ({ key: x.rule ?? 'else', name: x.rule ? `Rule ${x.rule}` : r.rules.length > 1 ? 'Everyone else' : 'Everyone', ...x }))} />
              </Section>
              {r.questions.map((q) => (
                <Section key={q.id} title={q.label} description="Where each answer sent people.">
                  <Splits most={Math.max(...q.answers.map((a) => a.n))} rows={q.answers.map((a) => ({ key: a.value, name: a.value, ...a }))} />
                </Section>
              ))}
            </div>
          )}
          {latest.length > 0 && (
            <Section title="Latest answers" description={latest.length > LATEST ? `The last ${LATEST}. The download has them all.` : undefined}>
              <ul className="-my-4 divide-y text-sm">
                {latest.slice(0, LATEST).map((a) => (
                  <li key={a.id} className="grid grid-cols-1 gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                    <div className="min-w-0">
                      <p className="font-medium break-words">{a.name ?? 'No name given'}</p>
                      {a.email && <a href={`mailto:${a.email}`} className="text-muted-foreground hover:text-foreground block break-words hover:underline">{a.email}</a>}
                      <p className="text-muted-foreground text-xs">{day.format(a.at)}</p>
                    </div>
                    <div className="grid min-w-0 grid-cols-1 gap-2">
                      <dl className="grid grid-cols-1 gap-1.5">
                        {a.answers.map((x) => <div key={x.questionId}><dt className="text-muted-foreground text-xs">{x.label}</dt><dd className="break-words whitespace-pre-line">{formatAnswer(x.value)}</dd></div>)}
                      </dl>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><ArrowRight aria-hidden="true" className="text-muted-foreground size-3.5" /><span className="sr-only">Sent to</span> {a.place}{a.bookingId ? <Link href={`/app/bookings/${a.bookingId}`} className="text-primary hover:underline">See the booking</Link> : a.bookable && <span className="text-muted-foreground">Hasn’t booked</span>}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  )
}

/** Rows of people, each with a bar, and where they went underneath. */
function Splits({ rows, most }: { rows: { key: string | number; name: string; n: number; booked: number; went: Went[] }[]; most: number }) {
  return (
    <ul className="grid grid-cols-1 gap-5 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-1 gap-1.5">
          <span className="flex items-baseline justify-between gap-4"><span className="min-w-0 break-words">{r.name}</span><span className="font-medium tabular-nums">{number(r.n)}<span className="sr-only"> {r.n === 1 ? 'time' : 'times'}</span></span></span>
          <BarLine of={r.n} most={most} />
          {r.went.map((w) => (
            <span key={`${w.bookable} ${w.place}`} className="text-muted-foreground flex items-baseline justify-between gap-4 text-xs"><span className="min-w-0 break-words">{w.place}{r.went.length > 1 && ` · ${countText(w.n, 'time')}`}</span>{w.bookable && <span className="whitespace-nowrap">{w.booked ? `${rateText(w.booked, w.n)} booked` : 'Nobody booked yet'}</span>}</span>
          ))}
        </li>
      ))}
    </ul>
  )
}
