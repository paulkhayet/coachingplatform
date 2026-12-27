import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-frame'

/** Pages that are mostly words: the policies and help. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader className="border-b" />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-8 sm:py-14 [&_a:not([data-slot=button])]:text-primary [&_a:not([data-slot=button])]:underline [&_h1]:mb-2 [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-5 [&_h3]:font-medium [&_li]:mt-1 [&_p]:mt-3 [&_p]:leading-relaxed [&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </main>
      <SiteFooter className="border-t px-4 py-6" />
    </div>
  )
}
