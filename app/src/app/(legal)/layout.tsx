import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-frame'
import { prose } from '@/components/prose'
import { cn } from '@/lib/utils'

/** Pages that are mostly words: the policies. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader className="border-b" />
      <main className={cn('mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-8 sm:py-14', prose)}>
        {children}
      </main>
      <SiteFooter className="border-t px-4 py-6" />
    </div>
  )
}
