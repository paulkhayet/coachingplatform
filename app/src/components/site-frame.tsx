import Link from 'next/link'
import { Logo } from '@/components/brand'
import { SiteFooter } from '@/components/site-footer'
import { cn } from '@/lib/utils'

// The pages around the app: the home page, signing in, the first screens, contact and legal. Our name is top left
// on each, so going from one to the next, and into the app, feels like one place. The home page is wider, with a
// taller bar and a bigger name (D-121).

export const siteWidth = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
export const homeWidth = 'mx-auto w-full max-w-310 px-5 sm:px-8 lg:px-10'

export function SiteHeader({ href = '/', home = false, className, children }: { href?: string; home?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <header className={className}>
      <div className={cn('flex items-center justify-between gap-3', home ? cn(homeWidth, 'h-17.5 max-sm:gap-2 md:h-20') : cn(siteWidth, 'h-16'))}>
        <Link href={href} aria-label="schedulefa.st home" className="flex rounded-md focus-ring"><Logo className={home ? 'text-[clamp(1.125rem,5vw,1.5rem)] tracking-[-0.045em] lg:gap-2.5 lg:text-[1.6875rem] [&_svg]:size-6.5 lg:[&_svg]:size-7.5' : 'text-lg [&_svg]:size-6.5'} /></Link>
        {children}
      </div>
    </header>
  )
}

/** A page with one thing to do, in the middle. */
export function SitePage({ className = 'max-w-md', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="not-dark:sm:bg-muted/30 grid min-h-svh grid-cols-1 grid-rows-[auto_1fr_auto]">
      <SiteHeader />
      <main className="px-5 pt-4 pb-10 sm:grid sm:place-items-center sm:py-8">
        <div className={cn('mx-auto grid w-full grid-cols-1 gap-6', className)}>{children}</div>
      </main>
      <SiteFooter className="px-5 py-6" />
    </div>
  )
}

/** That one thing. On phones there's no box around it, so nothing is squeezed. */
export function SiteCard({ title, description, as: Heading = 'h1', className, children }: { title?: React.ReactNode; description?: React.ReactNode; as?: 'h1' | 'h2'; className?: string; children?: React.ReactNode }) {
  return (
    <section className={cn('text-card-foreground sm:bg-card grid w-full grid-cols-1 gap-6 sm:rounded-2xl sm:border sm:p-7 sm:shadow-sm', className)}>
      {title && (
        <div className="grid gap-1.5">
          <Heading className={cn('font-semibold tracking-tight text-balance break-words', Heading === 'h1' ? 'text-2xl' : 'text-lg')}>{title}</Heading>
          {description && <p className="text-muted-foreground text-sm text-pretty break-words">{description}</p>}
        </div>
      )}
      {children}
    </section>
  )
}
