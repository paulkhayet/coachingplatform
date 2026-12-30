import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { HoverMenu } from '@/components/hover-menu'
import { GUIDES, SECTIONS } from '@/help/guides'
import { HELP_PATH } from '@/lib/settings-paths'
import { SectionIcon } from './section-icon'

/** Documentation in the top menu, with its sections inside (D-189). The words are made here, so the browser isn't sent every guide. */
export function DocsMenu({ current, className }: { current?: boolean; className?: string }) {
  return (
    <HoverMenu label="Documentation" href={HELP_PATH} current={current} className={className}>
      <ul className="grid max-h-[calc(100svh-10rem)] gap-0.5 overflow-y-auto p-2 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            {/* Not a Link: only the browser's own jump marks the section it lands on. */}
            <a href={`${HELP_PATH}#${s.id}`} className="hover:bg-muted focus-ring flex h-full gap-3 rounded-lg p-2.5 transition-colors">
              <SectionIcon id={s.id} />
              <span className="grid content-start gap-0.5">
                <span className="text-sm font-medium">{s.title}</span>
                <span className="text-muted-foreground text-xs leading-relaxed text-pretty">{s.about}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <Link href={HELP_PATH} className="bg-muted/40 text-primary hover:bg-muted focus-ring flex items-center gap-1.5 border-t px-5 py-3 text-sm font-medium transition-colors">See all {GUIDES.length} guides <ArrowRight aria-hidden="true" className="size-4" /></Link>
    </HoverMenu>
  )
}
