import { ChevronDown, CircleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Settings most people leave alone, each folded into a row that says what it's set to. */
export function Folds({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('bg-card text-card-foreground divide-y overflow-hidden rounded-xl border shadow-xs', className)} {...props} />
}

/** One of them. The browser's own <details>, so what's inside is still part of the form, and still found by searching the page. */
export function Fold({ title, badge, summary, wrong = false, open, startOpen, onOpenChange, children }: {
  title: string
  badge?: React.ReactNode
  /** What it's set to, while it's folded. */
  summary?: React.ReactNode
  /** Something in here needs fixing. */
  wrong?: boolean
  /** Leave both out when nothing else needs to open it. */
  open?: boolean
  /** Open at first, and theirs to close. */
  startOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}) {
  return (
    <details open={open ?? startOpen} onToggle={onOpenChange && ((e) => onOpenChange(e.currentTarget.open))} className="group/fold">
      <summary className="hover:bg-muted/50 focus-visible:ring-ring/35 flex cursor-pointer list-none items-center gap-4 px-5 py-3.5 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className={cn('grid min-w-0 flex-1 gap-x-4 gap-y-0.5', summary && 'sm:grid-cols-[11rem_minmax(0,1fr)]')}>
          <span className="font-medium">{title}</span>
          {wrong
            ? <span className="text-destructive flex items-center gap-1.5"><CircleAlert className="size-4 shrink-0" aria-hidden="true" /> Needs fixing</span>
            : summary && <span className="text-muted-foreground group-open/fold:sr-only">{summary}</span>}
        </span>
        {badge}
        <ChevronDown aria-hidden="true" className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open/fold:rotate-180" />
      </summary>
      <div className="grid gap-5 px-5 pt-2 pb-6">{children}</div>
    </details>
  )
}
