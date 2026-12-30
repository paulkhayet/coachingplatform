import { cn } from '@/lib/utils'

/** What the host says about cancelling, in their own words (D-161). */
export function CancelPolicy({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('grid gap-1 text-sm', className)}>
      <p className="font-medium">Cancellation policy</p>
      <p className="text-muted-foreground break-words whitespace-pre-line">{children}</p>
    </div>
  )
}
