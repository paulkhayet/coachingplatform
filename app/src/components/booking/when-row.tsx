import { timeRange } from '@/lib/booking/when'

/** The day as a little calendar leaf, with the date and time beside it. */
export function WhenRow({ start, end, timeZone, zone, children }: { start: Date; end: Date; timeZone: string; /** Says this instead of the time zone's own name. */ zone?: string; children?: React.ReactNode }) {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(start)
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3.5">
      <div aria-hidden="true" className="bg-background grid size-11 grid-rows-[auto_1fr] overflow-hidden rounded-lg border text-center">
        <span className="bg-primary text-primary-foreground text-[0.625rem] leading-4 font-semibold uppercase">{part({ month: 'short' })}</span>
        <span className="self-center text-base leading-none font-semibold">{part({ day: 'numeric' })}</span>
      </div>
      <div className="min-w-0">
        <p className="text-base leading-snug font-semibold">{part({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
        <p className="text-muted-foreground">{zone ? `${timeRange(start, end, timeZone)}, ${zone}` : timeRange(start, end, timeZone, { zone: true })}</p>
        {children}
      </div>
    </div>
  )
}
