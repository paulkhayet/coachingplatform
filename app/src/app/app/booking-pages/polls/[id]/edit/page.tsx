import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { z } from 'zod'
import { PageHeader } from '@/components/ui/page-header'
import { pollById } from '@/lib/booking/polls'
import { requireWorkspace } from '@/lib/workspace'
import { canRunLink } from '../../../client-links/access'
import { updatePoll } from '../../actions'
import { PollForm } from '../../form'
import { pollSetup } from '../../setup'

export const metadata: Metadata = { title: 'Edit poll' }

export default async function EditPollPage({ params }: { params: Promise<{ id: string }> }) {
  const workspace = await requireWorkspace()
  const { id } = await params
  const poll = z.uuid().safeParse(id).success ? await pollById(id) : null
  if (!poll || poll.businessId !== workspace.business.id || !canRunLink(workspace.membership, poll)) notFound()
  if (poll.booking) redirect(`/app/booking-pages/polls/${id}`)
  const { meetConnected: _meet, ...setup } = await pollSetup(workspace)
  const { page } = poll
  const now = new Date().toISOString()
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="Edit poll" back={{ href: `/app/booking-pages/polls/${id}`, label: page.title }} />
      <PollForm action={updatePoll.bind(null, id)} {...setup} editing answers={poll.votes.length} defaults={{ title: page.title, minutes: page.durationMinutes, description: page.description ?? '', locationType: page.locationType, locationDetail: page.locationDetail ?? '', host: page.hostMembershipId ?? '', times: poll.times.filter((t) => t > now) }} />
    </div>
  )
}
