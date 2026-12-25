import Link from 'next/link'
import { cn } from '@/lib/utils'

/** A few views of the same thing, side by side. With `small`, a narrow `@container` only shows the icons. */
export function Segments({ label, items, small = false, className }: { label: string; items: { label: string; href: string; current: boolean; icon?: React.ComponentType<{ className?: string }> }[]; small?: boolean; className?: string }) {
  return (
    <nav aria-label={label} className={cn('bg-muted flex w-fit gap-0.5 rounded-lg p-0.5 text-sm', className)}>
      {items.map(({ label, href, current, icon: Icon }) => (
        <Link key={href} href={href} aria-current={current ? 'page' : undefined} title={small ? label : undefined}
          className={cn('flex min-h-8 items-center gap-1.5 rounded-[calc(var(--radius)+1px)] px-3 transition-colors', small && '@max-2xl:px-2.5', current ? 'bg-card dark:bg-accent font-medium shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
          {Icon && <Icon className="size-4" aria-hidden="true" />}
          <span className={cn(small && '@max-2xl:sr-only')}>{label}</span>
        </Link>
      ))}
    </nav>
  )
}
