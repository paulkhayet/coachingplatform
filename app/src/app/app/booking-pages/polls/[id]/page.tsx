import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pencil, UserRoundPlus } from 'lucide-react'
import { z } from 'zod'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { answersText, canText, tally } from '@/lib/booking/poll-votes'
import { pollById, pollUrl, stillOpen } from '@/lib/booking/polls'
import { timeRange } from '@/lib/booking/when'
import { timeZoneLabel } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { requireWorkspace } from '@/lib/workspace'
import { canRunLink } from '../../client-links/access'
import { myZone } from '../../one-off/zone'
import { bookTime } from '../actions'
import { BookTime, DeletePoll } from '../results'

export const metadata: Metadata = { title: 'Poll' }
// Booking a time emails everyone who's coming.
export const maxDuration = 120

/** What people said to a poll (D-170), time by time, and where the host books one. */
export default async function PollPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const [{ id }, { done }] = await Promise.all([params, searchParams])
  const poll = z.uuid().safeParse(id).success ? await pollById(id) : null
  if (!poll || poll.businessId !== business.id || !canRunLink(membership, poll)) notFound()
  const { page, votes, booking } = poll
  const [zone, open] = await Promise.all([myZone(user.id, business.timezone), booking ? new Set<string>() : stillOpen(poll)])
  const url = pollUrl(poll.id)
  const times = tally(poll.times, votes, booking ? new Set([booking.startsAt.toISOString()]) : open)
  const now = Date.now()
  const day = (start: Date) => new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(start)
  const when = (start: Date) => `${day(start)}, ${timeRange(start, new Date(start.getTime() + page.durationMinutes * 60_000), zone)}`
  const missed = Number(/^missed-(\d+)$/.exec(done ?? '')?.[1] ?? 0)

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title={page.title} back={{ href: '/app/booking-pages/polls', label: 'Polls' }} actions={!booking && (
        <>
          {url && <CopyButton text={url} describe={`Copy the link for ${page.title}`} />}
          <Button asChild variant="outline" size="sm"><Link href={`/app/booking-pages/polls/${id}/edit`}><Pencil aria-hidden="true" /> Edit</Link></Button>
        </>
      )}>
        {page.durationMinutes} minutes · {answersText(votes.length)}
      </PageHeader>
      {done === 'made' && url && !votes.length && <Alert variant="success"><AlertDescription>Your poll is ready. Copy its link and send it to everyone who should come.</AlertDescription></Alert>}
      {done === 'saved' && <Alert variant="success"><AlertDescription>Saved.</AlertDescription></Alert>}
      {missed > 0 && booking && <Alert variant="warning"><AlertDescription>The meeting is booked, but {missed === 1 ? 'one person' : `${missed} people`} couldn’t be added. Check who’s coming on the booking, and tell anyone who’s missing yourself.</AlertDescription></Alert>}
      {booking && (
        <Alert variant="success">
          <AlertDescription><p>Booked for {when(booking.startsAt)}. <Link href={`/app/bookings/${booking.id}`} className="font-medium underline underline-offset-2">See the booking</Link></p></AlertDescription>
        </Alert>
      )}
      {!page.active && !booking && <Alert variant="warning"><AlertDescription>Whoever hosted this has left, so nobody can answer it. <Link href={`/app/booking-pages/polls/${id}/edit`} className="font-medium underline underline-offset-2">Choose who hosts</Link></AlertDescription></Alert>}

      <section aria-labelledby="times" className="grid grid-cols-1 gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="times" className="font-semibold">Times</h2>
          <p className="text-muted-foreground text-xs">In {timeZoneLabel(zone)}</p>
        </div>
        <ul className="bg-card divide-y rounded-xl border shadow-xs">
          {times.map((t) => {
            const start = new Date(t.start)
            const chosen = booking?.startsAt.toISOString() === t.start
            const free = open.has(t.start)
            const quiet = booking ? !chosen : !free
            return (
              <li key={t.start} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 text-sm sm:px-5">
                <div className={cn('grid min-w-0 flex-1 basis-56 gap-1', quiet && 'text-muted-foreground')}>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                    {when(start)}
                    {chosen ? <StatusBadge tone="success">Booked</StatusBadge> : !booking && (!free ? <StatusBadge tone="neutral">{start.getTime() <= now ? 'Passed' : 'Not free now'}</StatusBadge> : t.best && <StatusBadge tone="success">Best</StatusBadge>)}
                  </p>
                  {votes.length > 0 && (
                    <>
                      <div className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="bg-muted h-1.5 w-24 shrink-0 overflow-hidden rounded-full"><span className={cn('block h-full rounded-full', quiet ? 'bg-muted-foreground/40' : 'bg-primary')} style={{ width: `${(t.can.length / votes.length) * 100}%` }} /></span>
                        <span className="text-muted-foreground text-xs">{canText(t.can.length, votes.length)}</span>
                      </div>
                      {t.can.length > 0 && <p className="text-xs break-words">{t.can.map((v) => v.name).join(', ')}</p>}
                    </>
                  )}
                </div>
                {!booking && free && page.active && votes.length > 0 && <BookTime action={bookTime.bind(null, id, t.start)} when={when(start)} can={t.can.map(({ id, name }) => ({ id, name }))} cannot={t.cannot.map(({ id, name }) => ({ id, name }))} best={t.best} />}
              </li>
            )
          })}
        </ul>
      </section>

      {votes.length === 0 ? (
        <Empty icon={UserRoundPlus} title="No answers yet" action={url && <CopyButton text={url} describe={`Copy the link for ${page.title}`} />}>
          Send everyone the link. They say which times they can make, and we email you each time someone answers.
        </Empty>
      ) : (
        <Card>
          <CardContent className="grid grid-cols-1 gap-3">
            <h2 className="font-semibold">Who has answered</h2>
            <ul className="-mb-2 divide-y">
              {votes.map((v) => (
                <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-sm">
                  <span className="min-w-0 break-words">{v.name} <a href={`mailto:${v.email}`} className="text-muted-foreground hover:text-foreground text-xs break-all hover:underline">{v.email}</a></span>
                  <span className="text-muted-foreground text-xs">{v.times.length === 0 ? 'None of the times' : v.times.length === poll.times.length ? 'Any of the times' : `${v.times.length} of ${poll.times.length} times`}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {!booking && <DeletePoll id={id} answers={votes.length} />}
    </div>
  )
}
