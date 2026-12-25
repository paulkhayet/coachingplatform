import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { timeRange } from '@/lib/booking/when'
import { cn } from '@/lib/utils'

/** Text from a list of things that may be missing, with a dot between them. */
export function Dots({ children, className }: { children: React.ReactNode[]; className?: string }) {
  const parts = children.filter(Boolean)
  if (!parts.length) return null
  return (
    <p className={cn('text-muted-foreground text-sm break-words', className)}>
      {parts.map((part, i) => <span key={i}>{i > 0 && <span aria-hidden="true"> · </span>}{part}</span>)}
    </p>
  )
}

export type BookingItem = {
  id: string
  href: string
  start: Date
  end: Date
  /** Who's coming, or what it is when that's a group. */
  name: string
  /** The link read out loud, e.g. "Intro call with Hannah Weiss". */
  label: string
  details: React.ReactNode[]
  /** Only what's worth stopping for. */
  badges?: React.ReactNode
  /** A button of its own, e.g. "Join". */
  action?: React.ReactNode
  /** It isn't happening. */
  off?: boolean
}

/** Bookings under the day they're on. Each row opens its booking. `boxed` gives every day a card of its own. */
export function BookingDays({ bookings, timeZone, now, boxed = false }: { bookings: BookingItem[]; timeZone: string; now: Date; boxed?: boolean }) {
  const key = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const days = new Map<string, BookingItem[]>()
  for (const b of bookings) {
    const k = key.format(b.start)
    days.set(k, [...(days.get(k) ?? []), b])
  }
  const near = new Map([[-1, 'Yesterday'], [0, 'Today'], [1, 'Tomorrow']])
  const midnight = (k: string) => Date.parse(`${k}T00:00:00Z`)
  const today = key.format(now)
  const text = (k: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(midnight(k))
  return (
    <div className={cn('grid', boxed ? 'gap-6' : 'gap-4')}>
      {[...days].map(([k, items]) => {
        const name = near.get(Math.round((midnight(k) - midnight(today)) / 86_400_000))
        return (
          <section key={k} className="grid gap-2">
            <h2 className="text-sm font-semibold">
              {name ?? text(k, { weekday: 'long' })}{' '}
              <span className="text-muted-foreground font-normal">{text(k, { ...(name && { weekday: 'short' }), month: 'short', day: 'numeric', ...(Math.abs(midnight(k) - midnight(today)) > 180 * 86_400_000 && { year: 'numeric' }) })}</span>
            </h2>
            <ul className={cn('@container divide-y', boxed ? 'bg-card overflow-hidden rounded-xl border shadow-xs' : '-mx-5 border-y')}>
              {items.map((b) => {
                const happening = !b.off && b.start <= now && now < b.end
                return (
                  <li key={b.id} className={cn('has-[a:focus-visible]:ring-ring hover:bg-muted/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset relative flex items-center gap-3 py-3 transition-colors', boxed ? 'px-4 first:rounded-t-xl last:rounded-b-xl' : 'px-5')}>
                    <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 @xl:grid-cols-[9.25rem_minmax(0,1fr)]">
                      <p className={cn('text-sm tabular-nums @max-xl:text-muted-foreground', b.off && 'text-muted-foreground line-through')}>{timeRange(b.start, b.end, timeZone)}</p>
                      <div className="grid min-w-0 gap-0.5">
                        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <Link href={b.href} aria-label={b.label} className={cn('min-w-0 font-medium break-words outline-none after:absolute after:inset-0', b.off && 'text-muted-foreground')}>{b.name}</Link>
                          {happening && <Badge variant="accent">Now</Badge>}
                        </p>
                        <Dots>{b.details}</Dots>
                        {b.badges && <div className="flex flex-wrap gap-1.5 pt-1 empty:hidden">{b.badges}</div>}
                      </div>
                    </div>
                    {b.action && <div className="relative z-1 shrink-0">{b.action}</div>}
                    <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

export type RequestItem = {
  id: string
  href: string
  name: string
  label: string
  details: React.ReactNode[]
  /** What happens by when, e.g. "Answer by Sun, Dec 27, 12:00 PM". */
  deadline: string
  /** It's waiting for the host, not for the guest to pay. */
  answer: boolean
}

/** Requests that aren't booked yet (D-105). */
export function RequestList({ requests }: { requests: RequestItem[] }) {
  return (
    <ul className="divide-y">
      {requests.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="grid min-w-0 gap-0.5 text-sm">
            <p className="font-medium break-words">{r.name}</p>
            <Dots>{r.details}</Dots>
            <p>{r.deadline}</p>
          </div>
          <Button asChild variant={r.answer ? 'default' : 'outline'} size="sm"><Link href={r.href} aria-label={`${r.answer ? 'Answer' : 'View'} ${r.label}`}>{r.answer ? 'Answer' : 'View'}</Link></Button>
        </li>
      ))}
    </ul>
  )
}
