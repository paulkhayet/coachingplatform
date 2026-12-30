import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { SECTIONS, guidePath } from '@/help/guides'
import { cn } from '@/lib/utils'

/** Every guide, by section, with the one that's open showing where it is. Works without a script. */
export function GuideList({ current }: { current: string }) {
  return (
    <nav aria-label="Guides" className="grid gap-0.5 text-sm">
      {SECTIONS.map((section) => (
        <details key={section.id} open={section.guides.some((g) => g.name === current)} className="group/section">
          <summary className="hover:bg-muted flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-2 font-medium [&::-webkit-details-marker]:hidden focus-ring">
            <ChevronRight aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0 transition-transform duration-150 group-open/section:rotate-90" /> {section.title}
          </summary>
          <ul className="mt-0.5 mb-2 ml-3.5 grid gap-0.5 border-l pl-2">
            {section.guides.map((g) => (
              <li key={g.name}>
                <Link href={guidePath(g.name)} aria-current={g.name === current ? 'page' : undefined} className={cn('hover:bg-muted flex min-h-8 items-center rounded-md px-2 py-1 leading-snug focus-ring', g.name === current ? 'bg-accent text-accent-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>{g.title}</Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  )
}
