import Link from 'next/link'
import { KeepInView } from '@/components/keep-in-view'
import { LinkIcon, LinkLine } from '@/components/ui/link-pending'
import { cn } from '@/lib/utils'

/** A few views of the same thing, side by side. With `small`, a narrow `@container` only shows the icons. */
export function Segments({ label, items, small = false, className }: { label: string; items: { label: string; href: string; current: boolean; icon?: React.ComponentType<{ className?: string }> }[]; small?: boolean; className?: string }) {
  return (
    // More than fit on a phone scroll sideways, starting with the current one in view.
    <KeepInView><nav aria-label={label} className={cn('bg-muted relative flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.5 text-sm [scrollbar-width:none]', className)}>
      {items.map(({ label, href, current, icon: Icon }) => (
        <Link key={href} href={href} aria-current={current ? 'page' : undefined} title={small ? label : undefined}
          className={cn('relative flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-[calc(var(--radius)+1px)] px-3 transition-colors', small && '@max-2xl:px-2.5', current ? 'bg-card dark:bg-accent font-medium shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
          {Icon ? <LinkIcon className="size-4"><Icon className="size-4" aria-hidden="true" /></LinkIcon> : <LinkLine />}
          <span className={cn(small && '@max-2xl:sr-only')}>{label}</span>
        </Link>
      ))}
    </nav></KeepInView>
  )
}
