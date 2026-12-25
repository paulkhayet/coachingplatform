import { cn } from '@/lib/utils'

/** One thing you can do: what it is, what happens, and its button. */
export function ActionRow({ title, action, children, className }: { title: string; action: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4', className)}>
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5 text-sm">
        <h2 className="font-medium">{title}</h2>
        {children && <div className="text-muted-foreground text-pretty break-words">{children}</div>}
      </div>
      {action}
    </div>
  )
}
