import Link from 'next/link'
import { LinkLine } from '@/components/ui/link-pending'
import { cn } from '@/lib/utils'

/** A few things to choose one of, side by side: links on the page (D-106), and buttons in the calendar's popup (D-127). */
export function Choices({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

export const choiceClass = (current: boolean) =>
  cn('focus-ring relative max-w-full rounded-md border px-3 py-1.5 text-left text-sm break-words transition-colors', current ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/50')

/** The same, where each one is a link that changes the page. */
export const ChoiceLinks = ({ label, options }: { label: string; options: { label: string; href: string; current: boolean }[] }) => (
  <Choices label={label}>
    {options.map((c) => <Link key={c.href} href={c.href} scroll={false} prefetch={false} aria-current={c.current ? 'true' : undefined} className={choiceClass(c.current)}>{c.label}<LinkLine /></Link>)}
  </Choices>
)
