import Link from 'next/link'
import { DocsMenu } from '@/components/help/docs-menu'
import { Button } from '@/components/ui/button'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-frame'

/** The documentation (D-186): its home, and a page for each guide. Nobody has to sign in to read it. */
export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#main" className="bg-primary text-primary-foreground fixed top-3 left-4 z-50 -translate-y-24 rounded-md px-4 py-2 text-sm font-medium focus:translate-y-0">Skip to content</a>
      <SiteHeader className="border-b">
        <nav aria-label="Main navigation" className="relative flex items-center gap-1">
          <DocsMenu current className="max-sm:hidden" />
          <Button asChild variant="ghost" className="px-2.5 sm:px-3"><Link href="/sign-in">Sign in</Link></Button>
          <Button asChild className="max-[23rem]:hidden"><Link href="/sign-up">Get your link</Link></Button>
        </nav>
      </SiteHeader>
      {children}
      <SiteFooter className="border-t px-4 py-6" />
    </div>
  )
}
