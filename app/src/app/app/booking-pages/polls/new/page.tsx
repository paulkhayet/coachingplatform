import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { requireWorkspace } from '@/lib/workspace'
import { createPoll } from '../actions'
import { PollForm } from '../form'
import { pollSetup } from '../setup'

export const metadata: Metadata = { title: 'New poll' }

export default async function NewPollPage() {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.polls) redirect('/app/booking-pages/polls')
  const { meetConnected, hosts, ...setup } = await pollSetup(workspace)
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="New poll" back={{ href: '/app/booking-pages/polls', label: 'Polls' }}>Offer a few times, see who can make which, then book the best one.</PageHeader>
      <PollForm action={createPoll} hosts={hosts} {...setup} defaults={{ title: '', minutes: 30, description: '', locationType: meetConnected ? 'google_meet' : 'video_link', locationDetail: '', host: hosts.some((h) => h.id === membership.id) || !hosts.length ? membership.id : hosts[0].id, times: [] }} />
    </div>
  )
}
