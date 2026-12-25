import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader } from './card'

// The shape of a page while it's on its way (each loading.tsx). What's already known, like its title, is shown for
// real around these, so nothing jumps when the rest arrives.

/** Says it's loading to people who can't see the shapes. */
export function Loading({ what = 'Loading…', className, children }: { what?: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" className="min-w-0">
      <span className="sr-only">{what}</span>
      <div aria-hidden="true" className={cn('grid animate-pulse grid-cols-1 gap-6', className)}>{children}</div>
    </div>
  )
}

/** Where a line of text or a control will be. */
export function Bar({ className }: { className?: string }) {
  return <span className={cn('bg-muted block h-4 max-w-full rounded', className)} />
}

/** A card with its title and something in it. */
export function LoadingCard({ className, title = 'w-32', children }: { className?: string; title?: string; children: React.ReactNode }) {
  return (
    <Card className={className}>
      <CardHeader><Bar className={title} /></CardHeader>
      <CardContent className="grid grid-cols-1 gap-5">{children}</CardContent>
    </Card>
  )
}

const widths = ['w-40', 'w-28', 'w-36', 'w-24', 'w-32']

/** Rows of a list, each with a name and a line about it. */
export function LoadingRows({ rows = 4, icon = false, className }: { rows?: number; icon?: boolean; className?: string }) {
  return (
    <div className={cn('bg-card divide-y rounded-xl border shadow-xs', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          {icon && <Bar className="size-10 shrink-0 rounded-lg" />}
          <div className="grid flex-1 gap-2">
            <Bar className={widths[i % widths.length]} />
            <Bar className="h-3.5 w-56" />
          </div>
          <Bar className="size-4 shrink-0" />
        </div>
      ))}
    </div>
  )
}

/** Labels with a field under each. */
export function LoadingFields({ fields = 3, className }: { fields?: number; className?: string }) {
  return (
    <div className={cn('grid grid-cols-1 gap-5', className)}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="grid gap-2">
          <Bar className={cn('h-3.5', widths[i % widths.length])} />
          <Bar className="h-10 w-full rounded-md sm:h-9" />
        </div>
      ))}
    </div>
  )
}
