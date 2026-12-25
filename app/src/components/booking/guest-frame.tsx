import { cn } from '@/lib/utils'

// The two shapes every guest page has. On phones there's no box around them, so nothing is squeezed.

/** Who and what on the left, the thing to do on the right. */
export function GuestFrame({ side, children, boxed = false, innerRef }: {
  side: React.ReactNode
  children: React.ReactNode
  /** Keeps the box on phones too: inside someone else's website (D-096) it shows where we start and end. */
  boxed?: boolean
  innerRef?: React.Ref<HTMLDivElement>
}) {
  return (
    <div className={cn('text-card-foreground grid md:grid-cols-[19rem_minmax(0,1fr)]', boxed ? 'bg-card overflow-hidden rounded-xl border' : 'sm:bg-card sm:overflow-hidden sm:rounded-2xl sm:border sm:shadow-sm')}>
      <div className={cn('grid min-w-0 grid-cols-1 content-start gap-4 border-b md:border-r md:border-b-0', boxed ? 'p-5 sm:p-7' : 'pb-5 sm:p-7')}>{side}</div>
      <div ref={innerRef} className={cn('min-w-0 scroll-mt-2', boxed ? 'p-5 sm:p-7' : 'pt-5 sm:p-7')}>{children}</div>
    </div>
  )
}

/** One thing to read, such as a confirmation. */
export function GuestCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('text-card-foreground sm:bg-card mx-auto grid w-full max-w-lg gap-6 text-sm sm:rounded-2xl sm:border sm:p-8 sm:shadow-sm', className)}>{children}</div>
}

const tones = {
  success: 'bg-success/12 text-success',
  waiting: 'bg-primary/10 text-primary',
  plain: 'bg-muted text-muted-foreground',
}

/** How a guest page opens: a mark, what happened, and one line about it. */
export function StatusHeader({ icon: Icon, spin = false, tone = 'plain', title, children, as: Heading = 'h1' }: {
  icon: React.ComponentType<{ className?: string }>
  spin?: boolean
  tone?: keyof typeof tones
  title: React.ReactNode
  children?: React.ReactNode
  as?: 'h1' | 'h2'
}) {
  return (
    <div className="grid justify-items-center gap-1.5 text-center">
      <span aria-hidden="true" className={cn('mb-2 grid size-12 place-items-center rounded-full', tones[tone])}><Icon className={cn('size-6', spin && 'animate-spin')} /></span>
      <Heading className="max-w-full text-xl font-semibold tracking-tight text-balance break-words">{title}</Heading>
      {children && <div className="text-muted-foreground max-w-full text-pretty break-words">{children}</div>}
    </div>
  )
}

/** The facts of a booking, one under the other. */
export function Details({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 border-y py-5">{children}</div>
}

/** One fact, with its picture lined up under the date. */
export function DetailRow({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3.5">
      <Icon aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 justify-self-center" />
      <div className="min-w-0">
        {label && <p className="text-muted-foreground mb-0.5 text-xs">{label}</p>}
        {children}
      </div>
    </div>
  )
}
