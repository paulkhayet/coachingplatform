import { cn } from '@/lib/utils'

/** Nothing here yet: what would be, and how to get there. */
export function Empty({ icon: Icon, title, children, action, className }: { icon: React.ComponentType<{ className?: string }>; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('bg-card grid justify-items-center gap-4 rounded-xl border px-5 py-12 text-center', className)}>
      <span aria-hidden="true" className="bg-muted text-muted-foreground grid size-11 place-items-center rounded-full"><Icon className="size-5" /></span>
      <div className="grid max-w-sm gap-1">
        <h2 className="font-semibold text-balance break-words">{title}</h2>
        {children && <div className="text-muted-foreground text-sm text-pretty break-words">{children}</div>}
      </div>
      {action}
    </div>
  )
}
