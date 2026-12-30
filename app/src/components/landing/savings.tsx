import { formatCents } from '@/lib/booking/money'
import { cn } from '@/lib/utils'
import { afterYears, MONTHLY, PASSES_PRO_IN, teamFor } from './savings-math'

const YEARS = [1, 2, 3]
const TEAM = teamFor(5)

/** What paying once saves, next to a subscription at an ordinary price (D-183). */
export function Savings() {
  const most = afterYears(YEARS.at(-1)!).subscription
  const bar = 'h-3 rounded-r-[4px]'
  return (
    <div className="bg-card mt-12 grid grid-cols-1 gap-8 rounded-2xl border p-7 shadow-xs sm:mt-16 sm:p-9 lg:grid-cols-2 lg:items-center lg:gap-16 lg:p-11">
      <div className="grid content-start gap-4">
        <h3 className="text-2xl leading-tight font-semibold tracking-tight text-balance">Pro costs less than {PASSES_PRO_IN}&nbsp;months of a subscription.</h3>
        <p className="text-muted-foreground text-[0.9375rem] leading-[1.8] text-pretty">A {formatCents(MONTHLY.one)}-a-month scheduling plan has cost more by month {PASSES_PRO_IN}, and then keeps going. For a team of {TEAM.people}, it’s {formatCents(TEAM.once)} once instead of {formatCents(TEAM.aYear)} every year.</p>
        <p className="text-muted-foreground text-[0.9375rem] leading-[1.8] text-pretty">And it’s the whole thing: we take nothing from your payments, and our name comes off your page. Not every pay-once plan does that.</p>
      </div>
      <figure className="grid gap-5">
        <figcaption className="text-sm font-medium">What one person pays in total</figcaption>
        <ul className="grid gap-5">
          {YEARS.map(afterYears).map(({ years, subscription, pro }) => (
            <li key={years} className={cn('grid gap-2 text-sm', years === 2 && 'max-sm:hidden')}>
              <span className="text-muted-foreground">After {years} {years === 1 ? 'year' : 'years'}</span>
              {[{ what: 'Subscription', cents: subscription, color: 'bg-muted-foreground/45' }, { what: 'Pro', cents: pro, color: 'bg-primary' }].map(({ what, cents, color }) => (
                <span key={what} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
                  <span className={what === 'Pro' ? 'font-medium' : undefined}>{what}</span>
                  {/* Leaves room at the end of the longest for its price. */}
                  <span className="flex items-center gap-2.5 pr-12"><span aria-hidden="true" className={`${bar} ${color}`} style={{ width: `${(cents / most) * 100}%` }} /><span className="-mr-12 font-medium tabular-nums">{formatCents(cents)}</span></span>
                </span>
              ))}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs text-pretty">Next to {formatCents(MONTHLY.one)} a month for one person and {formatCents(MONTHLY.teamPerson)} a month for each person on a team, which are common prices for scheduling subscriptions.</p>
      </figure>
    </div>
  )
}
