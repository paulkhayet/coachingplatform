import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteCard, SitePage } from '@/components/site-frame'
import { DELETE_ACCOUNT_PATH } from '@/lib/settings-paths'
import { ContactForm } from './form'

export const metadata: Metadata = { title: 'Contact us' }

/** The public contact form, linked from the home page footer (D-067, D-068). */
export default async function ContactPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const plan = (await searchParams).plan ?? 'other'
  const corporate = plan === 'corporate'
  return (
    <SitePage className="max-w-lg">
      <SiteCard title={corporate ? 'Talk to us about Corporate' : 'Contact us'} description={corporate ? 'Tell us a little about your organization and we’ll get back to you about pricing and getting your team set up.' : <>Send us a message and we’ll get back to you. To delete your account, there’s no need to write: <Link href={DELETE_ACCOUNT_PATH} className="text-primary font-medium hover:underline">delete it yourself</Link>.</>}><ContactForm plan={plan} /></SiteCard>
    </SitePage>
  )
}
