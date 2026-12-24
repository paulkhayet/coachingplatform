import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LandingPage } from '@/components/landing/landing-page'
import { isSupabaseConfigured } from '@/lib/env'
import { getUser } from '@/lib/workspace'

const title = 'schedulefa.st: share your link, get booked'
const description = 'A free booking page that checks your Google Calendar, adds a Google Meet link and emails everyone the details. Pro and Team are one payment, not a subscription.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: 'https://www.schedulefa.st/' },
  openGraph: { title, description, url: 'https://www.schedulefa.st/', siteName: 'schedulefa.st', type: 'website' },
}

/** Signed-in people go straight to their workspace; everyone else sees the marketing page. */
export default async function Home() {
  if (isSupabaseConfigured && (await getUser())) redirect('/app')
  return <LandingPage />
}
