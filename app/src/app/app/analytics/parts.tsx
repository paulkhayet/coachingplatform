// What pages of numbers are made of: Analytics, and our own (D-147).

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { topFew, type Ranked } from '@/lib/booking/analytics-view'
import { cn } from '@/lib/utils'

export const number = (n: number) => n.toLocaleString('en-US')

/** One number, what it is, and a line that says more about it. */
export function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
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

export function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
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

export const BarLine = ({ of, most, muted }: { of: number; most: number; muted?: boolean }) => (
  <span aria-hidden="true" className="block h-2"><span className={cn('block h-full rounded-r-[4px]', muted ? 'bg-muted-foreground/40' : 'bg-primary')} style={{ width: `${(of / Math.max(1, most)) * 100}%` }} /></span>
)

/** The most used or most booked, each with a bar for how it compares, and its numbers beside it. */
export function RankedTable({ rows, heading, numbers, most = 6 }: { rows: Ranked[]; heading: string; numbers: { name: string; of: (r: Ranked) => string }[]; /** How many rows, counting the last one that adds up the rest. */ most?: number }) {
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
