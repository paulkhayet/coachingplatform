import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BrandStyle } from '@/components/booking/brand-style'
import { Logo } from '@/components/brand'
import { workspacePlan } from '@/lib/billing/server'
import { forwardOldLink } from '@/lib/booking/forward'
import { only, prefillFrom } from '@/lib/booking/prefill'
import { carriedTo, findPublicForm } from '@/lib/booking/routing-forms'
import { findPublicPage } from '@/lib/booking/server'
import { RoutingFormView } from '../../../b/[business]/[page]/form-view'
import { BookingPageView, chosenPerson, wantedTime } from '../../../b/[business]/[page]/view'

// An event type's booking page, or a form that leads to one (D-165), for other people's websites (D-096). It's the only page of ours that other sites
// may show inside theirs (see next.config.ts), so nothing here may depend on who is signed in, and every link
// opens a new tab: our other pages refuse to load in the frame.

const embedPath = (business: string, page?: string) => `/embed/${business}/${page}`

// Times change as people book, so never cache this page.
export const dynamic = 'force-dynamic'

// Search engines should send people to the real page, not to this one.
export const metadata: Metadata = { title: 'Book a time', robots: { index: false } }

export default async function EmbeddedBookingPage({ params, searchParams }: { params: Promise<{ business: string; page: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ business, page }, query] = await Promise.all([params, searchParams])
  const pub = await findPublicPage(business, page)
  const form = pub ? null : await findPublicForm(business, page)
  const found = pub ?? form
  if (!found) {
    await forwardOldLink(business, page, query, embedPath)
    notFound()
  }
  const { hideBranding } = (await workspacePlan(found.business.id)).limits
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-3 p-1">
      <BrandStyle businessId={found.business.id} />
      {pub ? <BookingPageView pub={pub} prefill={prefillFrom(query)} person={chosenPerson(pub, query)} wanted={wantedTime(query)} carried={await carriedTo(pub, only(query.form))} embedded />
        : form && <RoutingFormView found={form} prefill={prefillFrom(query)} embedded />}
      <footer className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pb-1 text-xs">
        {!hideBranding && <a href="/?ref=embed" target="_blank" className="flex items-center gap-1.5">Powered by <Logo className="text-xs [&_svg]:size-4" /></a>}
        <a href="/privacy" target="_blank" className="hover:text-foreground hover:underline">Privacy Policy</a>
      </footer>
    </main>
  )
}
