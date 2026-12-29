'use client'

import { useId, useState } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { countText, ticksFor, type Column } from '@/lib/booking/analytics-view'
import { cn } from '@/lib/utils'

export interface Series { name: string; one: string; description?: string; /** The values are dollars. */ money?: boolean; columns: Column[] }

const amount = (n: number, money = false) => (money ? `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0 })}` : n.toLocaleString('en-US'))

/**
 * How many there were each day, week or hour. Point at a column, tap it, or move along with the arrow keys to read it.
 * With several series, buttons switch between them: they share their labels, but never a chart. The table has them
 * all, so nothing depends on seeing or pointing.
 */
export function ColumnChart({ title, heading, series, tall = false }: { title: string; /** What the columns are, at the top of the table: "Day". */ heading: string; series: Series[]; tall?: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [which, setWhich] = useState(0)
  const titleId = useId()
  const { columns, one, description, money = false } = series[which]
  const ticks = ticksFor(Math.max(0, ...columns.map((c) => c.value)))
  const top = ticks[ticks.length - 1]
  const shown = active === null ? null : columns[active]
  const middle = active === null ? 0 : ((active + 0.5) / columns.length) * 100

  const move = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: Math.max(0, (active ?? columns.length) - 1), ArrowRight: Math.min(columns.length - 1, (active ?? -1) + 1), Home: 0, End: columns.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    setActive(to)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id={titleId} role="heading" aria-level={2}>{title}</CardTitle>
        {description && <CardDescription>{table && series.length > 1 ? series.map((s) => s.description).join(' ') : description}</CardDescription>}
        <CardAction className="-mt-1.5 -mr-1.5">
          <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => { setTable(!table); setActive(null) }} title={table ? 'Show as a chart' : 'Show as a table'} aria-label={`${title}: ${table ? 'show as a chart' : 'show as a table'}`}>
            {table ? <ChartColumn /> : <Table2 />}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-5">
        {series.length > 1 && !table && (
          <div role="group" aria-label={`${title}: what to show`} className="bg-muted flex w-fit gap-0.5 rounded-lg p-0.5 text-sm">
            {series.map((s, i) => (
              <button key={s.name} type="button" aria-pressed={i === which} onClick={() => { setWhich(i); setActive(null) }}
                className={cn('focus-ring min-h-8 rounded-[calc(var(--radius)+1px)] px-3 transition-colors', i === which ? 'bg-card dark:bg-accent font-medium shadow-xs' : 'text-muted-foreground hover:text-foreground')}>{s.name}</button>
            ))}
          </div>
        )}
        {table ? (
          <div tabIndex={0} role="region" aria-labelledby={titleId} className="focus-ring max-h-72 overflow-y-auto rounded-md">
            <table className="w-full text-sm">
              <thead className="bg-card sticky top-0 text-left">
                <tr className="text-muted-foreground"><th scope="col" className="pb-2 font-normal">{heading}</th>{series.map((s) => <th key={s.name} scope="col" className="pb-2 pl-3 text-right font-normal">{s.name}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {columns.map((c, i) => (
                  <tr key={c.label}>
                    <th scope="row" className="py-2 text-left font-normal">{c.label}</th>
                    {series.map((s) => <td key={s.name} className="py-2 pl-3 text-right tabular-nums">{amount(s.columns[i].value, s.money)}{s.columns[i].note && <span className="text-muted-foreground"> ({s.columns[i].note})</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5">
            <div aria-hidden="true" className={cn('text-muted-foreground relative text-right text-xs tabular-nums', money ? 'w-11' : 'w-8', tall ? 'h-52' : 'h-40')}>
              {ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>{amount(t, money)}</span>)}
            </div>
            <div
              tabIndex={0} role="group" aria-labelledby={titleId} aria-roledescription="chart"
              onKeyDown={move} onBlur={() => setActive(null)} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setActive(null) }}
              className={cn('focus-ring relative rounded-sm', tall ? 'h-52' : 'h-40')}
            >
              {ticks.map((t) => <span key={t} aria-hidden="true" className="bg-border absolute inset-x-0 h-px" style={{ bottom: `${(t / top) * 100}%` }} />)}
              <div aria-hidden="true" className="absolute inset-0 flex">
                {columns.map((c, i) => (
                  <span key={c.label} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
                    {c.value > 0 && <span className={cn('bg-primary block min-h-0.5 w-full max-w-6 rounded-t-[4px] transition-opacity', active !== null && active !== i && 'opacity-40')} style={{ height: `${(c.value / top) * 100}%` }} />}
                  </span>
                ))}
              </div>
              {shown && (
                <div
                  role="status" className="bg-foreground text-background pointer-events-none absolute z-10 grid w-max max-w-52 gap-0.5 rounded-md px-3 py-2 text-xs"
                  style={{ bottom: `calc(${(shown.value / top) * 100}% + 8px)`, left: `${middle}%`, transform: `translateX(-${middle}%)`, ...(shown.value / top > 0.7 ? { bottom: 'auto', top: '-8px' } : {}) }}
                >
                  <span className="text-sm font-semibold">{money ? amount(shown.value, true) : countText(shown.value, one)}</span>
                  <span className="opacity-75">{shown.label}</span>
                  {shown.note && <span className="opacity-75">{shown.note}</span>}
                </div>
              )}
            </div>
            <div aria-hidden="true" className="text-muted-foreground col-start-2 mt-2 flex h-4 text-xs">
              {columns.map((c, i) => (
                // With many thin columns, the last label is wider than its column, so it ends where the chart does.
                <span key={c.label} className={cn('flex min-w-0 flex-1 justify-center', columns.length > 12 && i === columns.length - 1 && 'justify-end')}>{c.tick && <span className={cn('whitespace-nowrap', c.tick.wide && 'max-sm:hidden')}>{c.tick.text}</span>}</span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
