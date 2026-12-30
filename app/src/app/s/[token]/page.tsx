import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BellOff, Mail } from 'lucide-react'
import { GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { SubmitButton } from '@/components/submit-button'
import { stopLink } from '@/lib/booking/server'
import { setStopped } from './actions'

export const metadata: Metadata = { title: 'Stop these emails', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Where an email's “Stop these emails” goes (D-158). Opening it changes nothing: mail software opens links by itself. */
export default async function StopEmailsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const found = await stopLink(token)
  if (!found) notFound()
  const { stopped, business, email } = found
  return (
    <GuestCard>
      <StatusHeader icon={stopped ? BellOff : Mail} title={stopped ? 'You won’t get these any more' : `Stop follow-up emails from ${business.name}?`}>
        {stopped
          ? <p>{business.name} won’t send follow-ups to {email}. You’ll still hear about anything you book.</p>
          : <p>They’re the ones sent after a meeting to {email}. You’ll still get confirmations and reminders for anything you book.</p>}
      </StatusHeader>
      <form action={setStopped.bind(null, token, !stopped)} className="grid">
        <SubmitButton variant={stopped ? 'outline' : 'default'} pendingLabel="One moment…">{stopped ? 'Get them again' : 'Stop them'}</SubmitButton>
      </form>
    </GuestCard>
  )
}
