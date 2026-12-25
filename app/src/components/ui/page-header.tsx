import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The top of every page in the app: where you came from, what this is, and what you can do with it. */
export function PageHeader({ title, back, actions, children, className }: { title: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode; /** One line about the page, if it needs one. */ children?: React.ReactNode; className?: string }) {
  return (
    <header className={cn('grid grid-cols-1 gap-3', className)}>
      {back && <Link href={back.href} className="text-muted-foreground hover:text-foreground -my-1 flex items-center gap-1.5 justify-self-start py-1 text-sm"><ArrowLeft className="size-4" aria-hidden="true" /> {back.label}</Link>}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 grid-cols-1 gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">{title}</h1>
          {children && <div className="text-muted-foreground max-w-2xl text-sm text-pretty">{children}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}
