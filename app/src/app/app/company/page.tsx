import type { Metadata } from 'next'
import { CircleCheck } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'
import { RANGES, comparedText, countText, overTime, periodFor, rangeFrom, rateText, shareText, type Range } from '@/lib/booking/analytics-view'
import { bookingPath } from '@/lib/booking/links'
import { sourceName } from '@/lib/booking/visit-source'
import { requireCompany, runsCompany } from '@/lib/company/access'
import { companyNumbers, needsAttention, newestAccounts, type Attention, type NewAccount } from '@/lib/company/numbers'
import { dollars, progressText, salesComparedText, siteCountedSince, sourceInText, whenText } from '@/lib/company/view'
import { troubles } from '@/lib/health'
import { stripeLivemode } from '@/lib/stripe/server'
import { cn } from '@/lib/utils'
import { getUser, requireWorkspace } from '@/lib/workspace'
import { ColumnChart } from '../analytics/column-chart'
import { BarLine, RankedTable, Section, Stat, number } from '../analytics/parts'
import { answered } from './actions'

// How schedulefa.st itself is doing (D-147), for whoever runs it. Everyone else gets "not found".

export const generateMetadata = async (): Promise<Metadata> => ({ title: runsCompany(await getUser()) ? 'Company' : 'Page not found', robots: { index: false } })

const NEWEST = 20

/** Steps with a bar each, and their share of the first number. */
function Steps({ rows, of }: { rows: { name: string; n: number }[]; of: number }) {
  return (
    <ol className="grid grid-cols-1 gap-4 text-sm">
      {rows.map((s, i) => (
        <li key={s.name} className="grid grid-cols-1 gap-1.5">
          <span className="flex items-baseline justify-between gap-4"><span>{s.name}</span><span className="font-medium tabular-nums">{number(s.n)}{i > 0 && <span className="text-muted-foreground font-normal"> · {shareText(s.n, of)}</span>}</span></span>
          <BarLine of={s.n} most={of} />
        </li>
      ))}
    </ol>
  )
}

function Rows({ rows }: { rows: { name: string; value: string; note?: string }[] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map((r) => (
        <div key={r.name} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-muted-foreground">{r.name}</dt>
          <dd className="text-right"><span className="font-medium">{r.value}</span>{r.note && <span className="text-muted-foreground block text-xs">{r.note}</span>}</dd>
        </div>
      ))}
    </dl>
  )
}

const mailto = (email: string) => `mailto:${encodeURIComponent(email).replace('%40', '@')}`

/** What they wrote. A long one starts folded. */
function Message({ text }: { text: string }) {
  if (text.length <= 200) return <p className="mt-1 break-words whitespace-pre-line">{text}</p>
  return (
    <details className="group mt-1">
      <summary className="cursor-pointer list-none rounded-sm [&::-webkit-details-marker]:hidden">
        <span className="line-clamp-2 break-words group-open:hidden">{text}</span>
        <span className="text-primary font-medium group-open:hidden">Read it all</span>
        <span className="text-primary hidden font-medium group-open:inline">Show less</span>
      </summary>
      <p className="mt-1 break-words whitespace-pre-line">{text}</p>
    </details>
  )
}

/** Problems first, then people waiting for an answer. */
function NeedsAttention({ a, stopped, when }: { a: Attention; stopped: boolean; when: (iso: string) => string }) {
  const problems = [
    ...(stopped ? [{ title: 'The 15-minute job has stopped', text: 'Reminders and calendar repairs aren’t going out. Look at the cron job in Supabase, then the logs in Vercel.' }] : []),
    ...(a.emails.n ? [{ title: `${countText(a.emails.n, 'email')} waiting to be sent`, text: `The oldest is from ${when(a.emails.since!)}. The site keeps trying. If the number grows, check Resend’s limits.` }] : []),
    ...(a.connections.length ? [{ title: `${countText(a.connections.length, 'connection')} to set up again`, text: `${a.connections.slice(0, 5).map((c) => `${c.name} (${c.what})`).join(', ')}${a.connections.length > 5 ? ` and ${a.connections.length - 5} more` : ''}. They’ve been told, and only they can fix it.` }] : []),
    ...(a.bookings.n ? [{ title: `${countText(a.bookings.n, 'upcoming booking')} with a calendar or meeting link problem`, text: `Across ${countText(a.bookings.accounts, 'account')}. The host sees what’s wrong on the booking.` }] : []),
  ]
  if (!problems.length && !a.messages.total) {
    return <p className="text-muted-foreground flex items-center gap-2 text-sm"><CircleCheck className="text-success size-4 shrink-0" aria-hidden="true" /> Nothing needs your attention.</p>
  }
  return (
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={2}>Needs attention</CardTitle></CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {problems.map((p) => <li key={p.title} className="grid grid-cols-1 gap-0.5 py-3 first:pt-0 last:pb-0"><span className="font-medium">{p.title}</span><span className="text-muted-foreground text-pretty break-words">{p.text}</span></li>)}
          {a.messages.newest.map((m) => (
            <li key={m.id} className="grid grid-cols-1 gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6">
              <div className="grid min-w-0 grid-cols-1 gap-0.5">
                <span className="font-medium break-words">Message from {m.name}</span>
                <span className="text-muted-foreground break-words">{[m.email, m.organization, m.teamSize && `${m.teamSize} people`, when(m.at)].filter(Boolean).join(' · ')}</span>
                {m.message && <Message text={m.message} />}
              </div>
              <div className="flex items-start gap-2">
                <Button asChild variant="outline" size="sm"><a href={`${mailto(m.email)}?subject=${encodeURIComponent('Your message to schedulefa.st')}`}>Reply</a></Button>
                <form action={answered}><input type="hidden" name="id" value={m.id} /><SubmitButton variant="ghost" size="sm" pendingLabel="Saving…" aria-label={`Mark the message from ${m.name} as answered`}>Mark answered</SubmitButton></form>
              </div>
            </li>
          ))}
        </ul>
        {a.messages.total > a.messages.newest.length && <p className="text-muted-foreground mt-3 text-xs">And {number(a.messages.total - a.messages.newest.length)} older messages.</p>}
      </CardContent>
    </Card>
  )
}

function Newest({ total, people, when }: { total: number; people: NewAccount[]; when: (iso: string) => string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Newest sign-ups</CardTitle>
        <CardDescription>{total > people.length ? `The newest ${people.length} of ${number(total)}, and how far each has got.` : 'Who has joined, and how far each has got.'}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {people.map((p) => {
            const { text, stuck } = progressText(p.progress)
            return (
              <li key={p.id} className="grid grid-cols-1 gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
                <div className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium break-words">{p.name ?? p.email}</span>
                    {p.plan !== 'Free' && <Badge variant={p.paid ? 'accent' : 'outline'}>{p.plan}{p.paid ? '' : ', free'}</Badge>}
                  </span>
                  <span className="text-muted-foreground block break-words">
                    <a href={mailto(p.email)} className="hover:text-foreground hover:underline">{p.email}</a>
                    {p.account && <> · <a href={bookingPath(p.account.slug)} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">/{p.account.slug}</a></>}
                  </span>
                </div>
                <div className="sm:text-right">
                  <span className={cn('block', stuck && 'text-muted-foreground')}>{text}{p.bookings > 0 && ` · ${countText(p.bookings, 'booking')}`}</span>
                  <span className="text-muted-foreground block text-xs sm:mt-0.5">Joined {when(p.joined)}{p.source && ` from ${sourceInText(p.source)}`}</span>
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireCompany()
  const { business } = await requireWorkspace()
  const range = rangeFrom((await searchParams).range)
  const now = new Date()
  const period = periodFor(range, now, business.timezone)
  const [c, newest, attention, trouble] = await Promise.all([companyNumbers(period, business.timezone), newestAccounts(NEWEST), needsAttention(now), troubles()])
  const { last, before } = RANGES[range]
  const when = (iso: string) => whenText(iso, now, business.timezone)
  const since = siteCountedSince(period)
  const columns = (days: { day: string; n: number }[]) => overTime(range, period.buckets, days.map((d) => ({ ...d, cancelled: 0 })))
  const { signUps, steps, visitors, bookings, sales } = c

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="How schedulefa.st is doing">Only you can see this. Your own accounts, and the ones Google and Zoom review with, aren’t counted.</PageHeader>
      <Segments label="How far back" items={(Object.keys(RANGES) as Range[]).map((r) => ({ label: RANGES[r].label, href: r === '30d' ? '/app/company' : `/app/company?range=${r}`, current: r === range }))} />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales" value={dollars(sales.cents)}>{salesComparedText(sales.cents, sales.before, before) ?? `Pro and Team, in the ${last}`}</Stat>
        <Stat label="Sign-ups" value={number(signUps.n)}>{comparedText(signUps.n, signUps.before, range) ?? `In the ${last}`}</Stat>
        <Stat label="Active accounts" value={number(bookings.accounts)}>{comparedText(bookings.accounts, bookings.accountsBefore, range) ?? `Had a booking in the ${last}`}</Stat>
        <Stat label="Bookings" value={number(bookings.n)}>{comparedText(bookings.n, bookings.before, range) ?? 'On everyone’s pages'}</Stat>
      </dl>

      <NeedsAttention a={attention} stopped={trouble.includes('schedule')} when={when} />

      <ColumnChart title="Over time" heading={{ '30d': 'Day', '12w': 'Week', '12m': 'Month' }[range]} tall series={[
        { name: 'Sign-ups', one: 'sign-up', description: 'People who made an account.', columns: columns(signUps.days) },
        { name: 'Visitors', one: 'visitor', description: 'People who opened our home or sign-up page.', columns: columns(visitors.days) },
        { name: 'Bookings', one: 'booking', description: 'Bookings on everyone’s pages, on the day they were made.', columns: columns(bookings.days) },
        { name: 'Sales', one: 'sale', money: true, description: 'Pro and Team, without what was refunded.', columns: columns(sales.days.map((d) => ({ day: d.day, n: d.cents / 100 }))) },
      ]} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-6">
          <Section title="From visit to sign-up" description="People who opened our home or sign-up page.">
            <Steps of={visitors.n} rows={[{ name: 'Visited the site', n: visitors.n }, { name: 'Opened the sign-up page', n: visitors.openedSignUp }, { name: 'Signed up', n: visitors.signedUp }]} />
            <p className="text-muted-foreground mt-5 text-xs text-pretty">{since && `${since} `}Someone who comes back another day, or signs up on another device, isn’t matched to their first visit, so “Signed up” can be lower here than above.</p>
          </Section>
          <Section title="Where visitors come from" description="The website or campaign that sent them.">
            {c.sources.length ? (
              <RankedTable heading="From" most={8} rows={c.sources.map((s) => ({ title: sourceName(s.source), n: s.n, visitors: s.n, booked: s.signedUp }))}
                numbers={[{ name: 'Visitors', of: (r) => number(r.visitors) }, { name: 'Signed up', of: (r) => rateText(r.booked, r.visitors) }]} />
            ) : <p className="text-muted-foreground text-sm">Nobody yet in the {last}.</p>}
          </Section>
        </div>
        <div className="grid grid-cols-1 gap-6">
          <Section title="After signing up" description={`How far the people who joined in the ${last} have got so far.`}>
            <Steps of={signUps.n} rows={[
              { name: 'Signed up', n: signUps.n }, { name: 'Made their page', n: steps.setUp }, { name: 'Connected a calendar', n: steps.calendar },
              { name: 'Someone opened their link', n: steps.opened }, { name: 'Got a booking from a guest', n: steps.booked }, { name: 'Paid', n: steps.paid },
            ]} />
            {signUps.n > steps.confirmed && <p className="text-muted-foreground mt-5 text-xs">{number(signUps.n - steps.confirmed)} {signUps.n - steps.confirmed === 1 ? 'hasn’t' : 'haven’t'} confirmed their email.</p>}
          </Section>
          <Section title="Sales" description={stripeLivemode ? `In the ${last}, before Stripe’s fees.` : 'Stripe is in test mode here, so none of this is real money.'}>
            <Rows rows={[
              { name: 'Pro', value: dollars(sales.pro.cents), note: countText(sales.pro.n, 'purchase') },
              { name: 'Team', value: dollars(sales.team.cents), note: `${countText(sales.team.n, 'purchase')}, ${countText(sales.team.seats, 'person', 'people')}` },
              { name: 'Refunded', value: dollars(sales.refunded.cents), note: `${countText(sales.refunded.n, 'purchase')}, not in the totals` },
              { name: 'Since the beginning', value: dollars(sales.ever.cents), note: countText(sales.ever.accounts, 'paying account') },
            ]} />
          </Section>
        </div>
      </div>

      <Section title="Accounts today">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm sm:grid-cols-3 xl:grid-cols-6">
          {[
            { name: 'Accounts', n: c.now.accounts, note: c.now.teams ? `${countText(c.now.teams, 'team')} among them` : null },
            { name: 'Paying', n: c.now.pro + c.now.team, note: c.now.pro + c.now.team ? `${number(c.now.pro)} Pro, ${number(c.now.team)} Team` : null },
            { name: 'Given a plan for free', n: c.now.given },
            { name: 'Google Calendar connected', n: c.now.calendars },
            { name: 'Zoom connected', n: c.now.zoom },
            { name: 'Taking payments', n: c.now.payments },
          ].map((r) => (
            <div key={r.name} className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{r.name}</dt>
              <dd className="text-lg font-semibold tabular-nums">{number(r.n)}{r.note && <span className="text-muted-foreground block text-xs font-normal">{r.note}</span>}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {newest.people.length > 0 && <Newest {...newest} when={when} />}

      <p className="text-muted-foreground text-xs text-pretty">Deleted accounts aren’t in any of these numbers, including what they paid. Stripe has every payment.</p>
    </div>
  )
}
