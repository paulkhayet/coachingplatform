import type { Metadata } from 'next'
import Link from 'next/link'
import { MailCheck } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { SiteCard } from '@/components/site-frame'
import { safeNext } from '@/lib/validation'
import { ResendForm } from '../forms'

export const metadata: Metadata = { title: 'Check your email' }

const messages: Record<string, { before: string; after: string; retry: string }> = {
  'sign-in': { before: 'If there’s an account for', after: ', we sent it a sign-in link.', retry: '/sign-in' },
  reset: { before: 'If there’s an account for', after: ', we sent it a link to choose a new password.', retry: '/forgot-password' },
}
const confirmation = { before: 'We sent a confirmation link to', after: '. Open it to finish setting up.', retry: '/sign-up' }
const again = { ...confirmation, before: 'We sent a new confirmation link to', after: '. Only the newest one works.' }

const linkClass = 'text-primary font-medium hover:underline'

/** Nobody can go on without that email, so this says what to do when it doesn't come. */
export default async function CheckEmailPage({ searchParams }: { searchParams: Promise<{ email?: string; kind?: string; again?: string; next?: string }> }) {
  const { email, kind, again: sentAgain, next: raw } = await searchParams
  const next = safeNext(raw, '/onboarding')
  const keep = raw ? `?next=${encodeURIComponent(next)}` : ''
  const known = messages[kind ?? '']
  const { before, after, retry } = known ?? (sentAgain ? again : confirmation)
  return (
    <SiteCard className="text-sm">
      <StatusHeader icon={MailCheck} tone="waiting" title="Check your email">{before} {email ? <strong className="text-foreground font-medium">{email}</strong> : 'your email'}{after}</StatusHeader>
      <p className="text-muted-foreground text-center text-pretty">Nothing after a few minutes? Look in your spam folder, and mark it “not spam” so the next ones reach you.{known && <> Or <Link href={retry} className={linkClass}>try again</Link>.</>}</p>
      {!known && email && <ResendForm email={email} next={next} />}
      <div className="text-muted-foreground grid gap-1 text-center">
        {known ? <p><Link href="/sign-in" className={linkClass}>Back to sign in</Link></p> : (
          <>
            <p>Wrong address? <Link href={`${retry}${keep}`} className={linkClass}>Sign up again</Link></p>
            <p>Already have an account? <Link href={`/sign-in${keep}`} className={linkClass}>Sign in</Link></p>
          </>
        )}
      </div>
    </SiteCard>
  )
}
