import { formatCents } from '@/lib/booking/money'
import { cn } from '@/lib/utils'
import { CHECKED, costsFor, YEARS } from './rivals'

const TEAM = 5

function Costs({ people, title }: { people: number; title: string }) {
  const costs = costsFor(people)
  const most = Math.max(...costs.map((c) => c.total))
  return (
    <figure className="grid content-start gap-5">
      <figcaption className="font-semibold tracking-tight">{title}</figcaption>
      <ul className="grid gap-4">
        {costs.map(({ name, plan, ours, cents, total }) => (
          <li key={name} className="grid gap-1.5 text-sm">
            <span className="flex items-baseline justify-between gap-x-3">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={ours ? 'font-semibold' : 'font-medium'}>{name} {plan}</span>{' '}
                <span className="text-muted-foreground">{formatCents(cents)} {ours ? 'once' : 'a year'}</span>
              </span>{' '}
              <span className="font-semibold tabular-nums">{formatCents(total)}</span>
            </span>
            <span aria-hidden="true" className={cn('h-3 min-w-1.5 rounded-r-[4px]', ours ? 'bg-primary' : 'bg-muted-foreground/45')} style={{ width: `${(total / most) * 100}%` }} />
          </li>
        ))}
      </ul>
    </figure>
  )
}

/** Our prices next to other schedulers' (D-184). The small print is part of it: it says what's compared, and that cheaper plans exist. */
export function Savings() {
  return (
    <div className="bg-card mt-12 grid grid-cols-1 gap-8 rounded-2xl border p-6 shadow-xs sm:mt-16 sm:gap-10 sm:p-9 lg:p-11">
      <div className="mx-auto grid max-w-2xl gap-3 text-center">
        <h3 className="text-2xl leading-tight font-semibold tracking-tight text-balance">What you’d pay over {YEARS} years</h3>
        <p className="text-muted-foreground text-[0.9375rem] leading-[1.8] text-pretty">Pro and Team keep our name off your page and take nothing from your payments. The others are yearly subscriptions, each the cheapest that keeps its name off your page.</p>
      </div>
      <div className="grid gap-10 md:grid-cols-2 lg:gap-16">
        <Costs people={1} title="One person" />
        <Costs people={TEAM} title={`A team of ${TEAM}`} />
      </div>
      <p className="text-muted-foreground border-t pt-6 text-xs leading-[1.8] text-pretty">Prices from their websites on {CHECKED}, for paying by the year, before tax. They have cheaper plans, as we do, with their names on your page: Calendly and Cal.com are free for one person, and SavvyCal starts at $120 a year. Features differ, so look at what you need. Calendly, Cal.com and SavvyCal are their owners’ trademarks, and none of them has anything to do with us.</p>
    </div>
  )
}
