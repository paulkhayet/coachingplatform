import Link from 'next/link'
import { Logo } from '@/components/brand'
import { BrandStyle } from './brand-style'
import { SiteFooter } from '@/components/site-footer'
import { workspacePlan } from '@/lib/billing/server'

/** The frame around public booking pages: no sign-in, minimal chrome. Paid plans leave our name off (D-083). */
export async function PublicShell({ businessId, children }: { businessId: string | null; children: React.ReactNode }) {
  const hideBranding = businessId ? (await workspacePlan(businessId)).limits.hideBranding : false
  return (
    <div className="not-dark:sm:bg-muted/30 grid min-h-svh grid-cols-1 grid-rows-[1fr_auto]">
      {businessId && <BrandStyle businessId={businessId} />}
      <main className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-4 sm:py-8 md:py-14">{children}</main>
      <footer className="grid justify-items-center gap-2 p-6">
        {!hideBranding && <Link href="/?ref=booking-page" className="text-muted-foreground flex items-center gap-1.5 text-xs">Powered by <Logo className="text-xs [&_svg]:size-4" /></Link>}
        <SiteFooter unbranded={hideBranding} />
      </footer>
    </div>
  )
}
