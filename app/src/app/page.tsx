import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { CountSiteVisit } from '@/components/booking/count-visit'
import { LandingPage } from '@/components/landing/landing-page'
import { homeUrl, isSupabaseConfigured } from '@/lib/env'
import { getUser } from '@/lib/workspace'

const title = 'schedulefa.st: share your link, get booked'
const description = 'A free booking page that checks your Google Calendar, adds a Google Meet link and emails everyone the details. Pro and Team are one payment, not a subscription.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: `${homeUrl}/` },
  // The picture is made from docs/brand/share-image.html. It's only for this page: booking pages are other people's (D-097).
  openGraph: {
    title, description, url: `${homeUrl}/`, siteName: 'schedulefa.st', type: 'website',
    images: [{ url: `${homeUrl}/brand/share.png`, width: 1200, height: 630, alt: 'schedulefa.st. Share your link. Get booked. Free, or pay once.' }],
  },
  twitter: { card: 'summary_large_image' },
}

/** Shows Zoom that this domain is ours (D-140), which its review asks for. It isn't a secret. */
const ZOOM_DOMAIN = 'ZOOM_verify_28a3a02faf90420d8a2009f8e3fc6d70'

/** Signed-in people go straight to their workspace; everyone else sees the marketing page. */
export default async function Home() {
  if (isSupabaseConfigured && (await getUser())) redirect('/app')
  return (
    <>
      {/* Here rather than in `metadata`, which can arrive after the head. */}
      <meta name="zoom-domain-verification" content={ZOOM_DOMAIN} />
      <CountSiteVisit />
      <LandingPage />
    </>
  )
}
