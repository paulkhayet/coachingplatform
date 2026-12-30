import Link from 'next/link'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight } from 'lucide-react'
import { prose } from '@/components/prose'
import { siteWidth } from '@/components/site-frame'
import { Badge } from '@/components/ui/badge'
import { GUIDES, HELP_PATH, around, findGuide, guidePath, plansFor } from '@/help/guides'
import { blocks } from '@/help/text'
import { SUPPORT } from '@/lib/site'
import { SUPPORT_PATH } from '@/lib/settings-paths'
import { cn } from '@/lib/utils'
import { Body } from './body'
import { GuideList } from './guide-list'
import { SearchBox } from './search-box'

/** With fewer headings than this, the page is short enough to see whole. */
const LONG = 4

/** One guide, in the documentation's frame: where it is, what it says, and where to go next. `children` stand in for its words. */
export function GuidePage({ name, children }: { name: string; children?: React.ReactNode }) {
  const guide = findGuide(name)!
  const headings = blocks(guide.body).flatMap((b) => (b.type === 'heading' && b.level === 2 ? [b] : []))
  const contents = !children && headings.length >= LONG
  const { before, after } = around(name)
  const plans = plansFor(guide)
  const related = (guide.related ?? []).flatMap((r) => GUIDES.find((g) => g.name === r) ?? [])
  return (
    <div className={cn(siteWidth, 'grid flex-1 grid-cols-1 content-start gap-x-12 py-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:py-10', contents && 'xl:grid-cols-[15.5rem_minmax(0,1fr)_11rem]')}>
      <aside className="grid grid-cols-1 content-start gap-3 lg:sticky lg:top-6 lg:max-h-[calc(100svh-3rem)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-4 lg:self-start">
        <SearchBox />
        <div className="-mx-1 hidden overflow-y-auto px-1 pb-4 lg:block"><GuideList current={name} /></div>
        <details className="group/all rounded-lg border lg:hidden">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3.5 text-sm font-medium [&::-webkit-details-marker]:hidden focus-ring">All guides <ChevronDown aria-hidden="true" className="text-muted-foreground size-4 transition-transform duration-150 group-open/all:rotate-180" /></summary>
          <div className="border-t p-2"><GuideList current={name} /></div>
        </details>
      </aside>
      <main id="main" className="min-w-0 max-w-2xl pt-7 lg:pt-0">
        <nav aria-label="Where you are" className="text-muted-foreground mb-4 flex flex-wrap items-center gap-1.5 text-sm">
          <Link href={HELP_PATH} className="hover:text-foreground hover:underline">Documentation</Link>
          <ChevronRight aria-hidden="true" className="size-3.5" />
          <Link href={`${HELP_PATH}#${guide.section.id}`} className="hover:text-foreground hover:underline">{guide.section.title}</Link>
        </nav>
        <article className={prose}>
          {children ?? <>
            <h1 className="text-balance">{guide.title}</h1>
            <p className="text-muted-foreground mt-0! text-lg text-pretty">{guide.description}</p>
            {plans && <p className="flex flex-wrap items-center gap-2 text-sm"><Badge variant={plans === 'Every plan' ? 'secondary' : 'accent'}>{plans}</Badge>{plans !== 'Every plan' && <Link href="/help/plans">What’s in each plan</Link>}</p>}
            <Body text={guide.body} />
          </>}
        </article>
        <div className="mt-12 grid gap-8 border-t pt-8">
          {related.length > 0 && (
            <div>
              <h2 className="font-semibold">Related guides</h2>
              <ul className="mt-2 grid gap-1">{related.map((g) => <li key={g.name}><Link href={guidePath(g.name)} className="text-primary underline-offset-4 hover:underline">{g.title}</Link></li>)}</ul>
            </div>
          )}
          {!children && <p className="text-muted-foreground text-sm">Still stuck? <Link href={SUPPORT_PATH} className="text-primary font-medium underline-offset-4 hover:underline">Ask us</Link> and we’ll answer {SUPPORT.reply}.</p>}
          <nav aria-label="Previous and next" className="grid gap-3 sm:grid-cols-2">
            {before ? <Link href={guidePath(before.name)} className="hover:bg-muted/50 focus-ring grid content-start gap-1 rounded-xl border p-4 text-sm transition-colors"><span className="text-muted-foreground flex items-center gap-1.5 text-xs"><ArrowLeft aria-hidden="true" className="size-3.5" /> Previous</span><span className="font-medium">{before.title}</span></Link> : <span className="max-sm:hidden" />}
            {after && <Link href={guidePath(after.name)} className="hover:bg-muted/50 focus-ring grid content-start gap-1 rounded-xl border p-4 text-sm transition-colors sm:justify-items-end sm:text-right"><span className="text-muted-foreground flex items-center gap-1.5 text-xs">Next <ArrowRight aria-hidden="true" className="size-3.5" /></span><span className="font-medium">{after.title}</span></Link>}
          </nav>
        </div>
      </main>
      {contents && (
        <nav aria-label="On this page" className="sticky top-6 hidden content-start gap-2 self-start text-sm xl:grid">
          <p className="font-medium">On this page</p>
          <ul className="grid gap-2 border-l">{headings.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-muted-foreground hover:text-foreground focus-ring block border-l-2 border-transparent pl-3 leading-snug">{h.text}</a></li>)}</ul>
        </nav>
      )}
    </div>
  )
}
