import { cn } from '@/lib/utils'

/** A browser window with a screen in it. It's a picture: `label` describes it, and nothing in it can be reached, unless it's `live`. */
export function Frame({ url, label, live = false, className, children }: { url: string; label: string; live?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <figure role={live ? 'group' : 'img'} aria-label={label} className={cn('bg-card text-card-foreground overflow-hidden rounded-xl border text-left shadow-xl shadow-black/5', live && 'border-primary/50 ring-primary/10 ring-4', className)}>
      <div aria-hidden="true" className="bg-muted/60 text-muted-foreground flex h-9 items-center gap-3 border-b px-3.5 text-xs">
        <span className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="bg-foreground/15 size-2 rounded-full" />)}</span>
        <span className="bg-background min-w-0 flex-1 truncate rounded-md px-3 py-1 text-center">{url}</span>
        <span className="w-9 max-sm:hidden" />
      </div>
      <div aria-hidden={live ? undefined : true} inert={!live} className={cn('@container', !live && 'select-none')}>{children}</div>
    </figure>
  )
}
