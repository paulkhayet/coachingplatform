import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Clock, Globe, Mail } from 'lucide-react'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { businessLogoUrl } from '@/lib/business-logo'
import { forwardOldLink } from '@/lib/booking/forward'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { prefillFrom, prefillQuery } from '@/lib/booking/prefill'
import { hostPreview } from '@/lib/booking/preview'
import { listPublicPages } from '@/lib/booking/server'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { workspacePlan } from '@/lib/billing/server'
import { publicIntake } from '@/lib/intake/server'

export async function generateMetadata({ params }: { params: Promise<{ business: string }> }): Promise<Metadata> {
  const found = await listPublicPages((await params).business)
  return found ? hostPreview(found.business, (await workspacePlan(found.business.id)).limits.hideBranding) : { title: 'Not found' }
}

export default async function BusinessBookingIndex({ params, searchParams }: { params: Promise<{ business: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ business }, query] = await Promise.all([params, searchParams])
  const found = await listPublicPages(business)
  if (!found) {
    await forwardOldLink(business, undefined, query)
    notFound()
  }
  // The inquiry form (D-074), when the business has it on and its plan includes it.
  const intake = await publicIntake(found.business.slug)
  const takesInquiries = Boolean(intake?.settings?.enabled) && (await workspacePlan(found.business.id)).limits.teamDashboard
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <div className="flex items-start gap-4">
        {found.business.kind === 'personal'
          ? <Avatar name={found.business.name} src={await profilePhotoUrl(found.photoPath)} className="size-16 text-xl" />
          : <BusinessMark name={found.business.name} logoUrl={businessLogoUrl(found.business.logoPath)} className="size-16 rounded-lg text-2xl" />}
        <div className="grid min-w-0 gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{found.business.name}</h1>
          {found.business.about && <p className="text-sm whitespace-pre-line">{found.business.about}</p>}
          {(found.business.websiteUrl || found.business.contactEmail) && (
            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {found.business.websiteUrl && (
                <a href={found.business.websiteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
                  <Globe className="size-3.5" /> {found.business.websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </a>
              )}
              {found.business.contactEmail && (
                <a href={`mailto:${found.business.contactEmail}`} className="inline-flex items-center gap-1.5 hover:underline"><Mail className="size-3.5" /> {found.business.contactEmail}</a>
              )}
            </div>
          )}
          {(found.pages.length > 0 || !takesInquiries) && <p className="text-muted-foreground mt-1 text-sm">Choose what you’d like to book.</p>}
        </div>
      </div>
      {takesInquiries && (
        <Link href={bookingPath(found.business.slug, 'inquire')}>
          <Card className="hover:border-primary/50 border-primary/30 bg-primary/5 transition-colors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">Ask about coaching <ArrowRight className="size-4" aria-hidden="true" /></CardTitle>
              <CardDescription>Tell {found.business.name} what you’re looking for and they’ll get back to you. No account needed.</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      )}
      {found.pages.length === 0 ? (
        !takesInquiries && <p className="text-muted-foreground text-sm">There’s nothing to book here right now.</p>
      ) : (
        <div className="grid gap-3">
          {found.pages.map((p) => (
            <Link key={p.slug} href={`${bookingPath(found.business.slug, p.slug)}${prefillQuery(prefillFrom(query))}`}>
              <Card className="hover:border-primary/50 transition-colors">
                <CardHeader>
                  <CardTitle>{p.title}</CardTitle>
                  <CardDescription className="flex items-center gap-1.5"><Clock className="size-3.5" /> {lengthText(lengthOptions(p))}{p.places ? ` · Group event for up to ${p.places} guests` : ''}</CardDescription>
                </CardHeader>
                {p.description && <CardContent className="text-muted-foreground text-sm">{p.description}</CardContent>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
