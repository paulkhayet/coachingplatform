import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarX2, CircleCheck, Clock, MapPin, Video } from 'lucide-react'
import { GuestCard, GuestFrame, StatusHeader } from '@/components/booking/guest-frame'
import { LocalTime } from '@/components/booking/local-time'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { businessLogoUrl } from '@/lib/business-logo'
import { pollForPage, pollIdFromToken, pollUrl, stillOpen } from '@/lib/booking/polls'
import { MAX_VOTERS } from '@/lib/booking/poll-votes'
import { clientLinkPage } from '@/lib/booking/server'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { sendVote } from './actions'
import { myVote } from './mine'
import { VoteForm } from './vote-form'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const id = pollIdFromToken((await params).token)
  const poll = id ? await pollForPage(id) : null
  return { title: poll ? `${poll.page.title} · ${poll.businessName}` : 'Poll', robots: { index: false } }
}
// The answers change all the time.
export const dynamic = 'force-dynamic'

const WHERE = { video_link: 'Video call', phone: 'Phone call', in_person: 'In person', zoom: 'Zoom call', google_meet: 'Google Meet' }

/** Where people say which of a host's times they can make (D-170). No account needed, and nobody sees who else has answered. */
export default async function PollPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const id = pollIdFromToken(token)
  const poll = id ? await pollForPage(id) : null
  if (!poll || !pollUrl(poll.id)) notFound()
  if (poll.booking) {
    return (
      <GuestCard>
        <StatusHeader icon={CircleCheck} tone="success" title="A time has been chosen">{poll.page.title} with {poll.businessName}. If you’re coming, we’ve emailed you the details. If you didn’t get an email, contact {poll.businessName}.</StatusHeader>
        <div className="border-t pt-5"><LocalTime start={poll.booking.startsAt.toISOString()} end={poll.booking.endsAt.toISOString()} zone={null} /></div>
      </GuestCard>
    )
  }
  const [pub, open, cookie] = await Promise.all([clientLinkPage(poll), stillOpen(poll), myVote()])
  const mine = poll.votes.find((v) => v.id === cookie)
  if (!pub || !open.size) {
    return <GuestCard><StatusHeader icon={CalendarX2} title={pub ? 'None of these times are open any more' : 'This poll is closed'}>Contact {poll.businessName} to find a time.</StatusHeader></GuestCard>
  }
  const personal = pub.business.kind === 'personal'
  const W = poll.page.locationType === 'in_person' ? MapPin : Video
  return (
    <GuestFrame side={
      <>
        <div className="grid grid-cols-1 gap-3">
          <div className="flex items-center gap-2.5">
            {personal
              ? <Avatar name={pub.business.name} src={await profilePhotoUrl(pub.photoPath)} className="size-9 text-sm" />
              : <BusinessMark name={pub.business.name} logoUrl={businessLogoUrl(pub.business.logoPath)} className="size-9 text-sm" />}
            <span className="text-muted-foreground min-w-0 text-sm font-medium break-words">{pub.business.name}</span>
          </div>
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{poll.page.title}</h1>
        </div>
        <div className="text-muted-foreground grid gap-2 text-sm">
          <span className="flex items-start gap-2.5"><Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {poll.page.durationMinutes} minutes{personal ? '' : ` with ${pub.hostName}`}</span>
          <span className="flex items-start gap-2.5"><W aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {WHERE[poll.page.locationType]}</span>
        </div>
        {poll.page.description && <p className="text-sm break-words whitespace-pre-line">{poll.page.description}</p>}
      </>
    }>
      <VoteForm
        action={sendVote.bind(null, token)}
        minutes={poll.page.durationMinutes}
        times={poll.times.filter((t) => open.has(t)).map((start) => ({ start, others: poll.votes.filter((v) => v !== mine && v.times.includes(start)).length }))}
        mine={mine && { name: mine.name, email: mine.email, times: mine.times }}
        business={pub.business.name}
        full={!mine && poll.votes.length >= MAX_VOTERS}
      />
    </GuestFrame>
  )
}
