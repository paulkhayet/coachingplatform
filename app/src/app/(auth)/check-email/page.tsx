import type { Metadata } from 'next'
import Link from 'next/link'
import { MailCheck } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { SiteCard } from '@/components/site-frame'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Check your email' }

const messages: Record<string, { before: string; after: string }> = {
  'sign-in': { before: 'If there’s an account for', after: ', we sent it a sign-in link. Open it in this browser to sign in.' },
  reset: { before: 'If there’s an account for', after: ', we sent it a link to choose a new password. Open it in this browser.' },
}
const confirmation = { before: 'We sent a confirmation link to', after: '. Open it in this browser to finish setting up.' }

export default async function CheckEmailPage({ searchParams }: { searchParams: Promise<{ email?: string; kind?: string }> }) {
  const { email, kind } = await searchParams
  const { before, after } = messages[kind ?? ''] ?? confirmation
  return (
    <SiteCard className="text-sm">
      <StatusHeader icon={MailCheck} tone="waiting" title="Check your email">{before} {email ? <strong className="text-foreground font-medium">{email}</strong> : 'your email'}{after}</StatusHeader>
      <Button asChild variant="outline" className="justify-self-center"><Link href="/sign-in">Back to sign in</Link></Button>
    </SiteCard>
  )
}
