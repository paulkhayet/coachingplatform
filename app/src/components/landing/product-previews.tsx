import { CalendarPlus, CircleCheck, Ellipsis, ExternalLink, MapPin, Phone, Plus, Video } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { DetailRow, Details, StatusHeader } from '@/components/booking/guest-frame'
import { WhenRow } from '@/components/booking/when-row'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { BookingDemo } from './booking-demo'
import { HOST, LINK, sampleMonth } from './sample'

// Real schedulefa.st screens for the home page, made from the app's own parts with sample people (example.com
// addresses). They're laid out by the space they have, like the real ones, so they stay sharp on a phone. Keep
// them in step when the screens they copy change: b/[business]/[page] (picker.tsx, slot-picker.tsx) and its
// booked page, app/booking-pages and app/bookings. They show a personal account (D-077, D-083).

/** A Button's look, without anything to press. */
function UiButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return <Button asChild {...props}><span>{children}</span></Button>
}

/** A browser window with a screen in it. It's a picture: `label` describes it, and nothing in it can be reached, unless it's `live`. */
function Frame({ url, label, live = false, className, children }: { url: string; label: string; live?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <figure role={live ? 'group' : 'img'} aria-label={label} className={cn('bg-card text-card-foreground overflow-hidden rounded-xl border text-left shadow-xl shadow-black/5', live && 'border-primary/50 ring-primary/10 ring-4', className)}>
      <div aria-hidden="true" className="bg-muted/60 text-muted-foreground flex h-9 items-center gap-3 border-b px-3.5 text-xs">
        <span className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="bg-foreground/15 size-2 rounded-full" />)}</span>
        <span className="bg-background min-w-0 flex-1 truncate rounded-md px-3 py-1 text-center">{url}</span>
        <span className="w-9 max-sm:hidden" />
      </div>
      <div aria-hidden={live ? undefined : true} inert={!live} className={cn('@container', !live && 'select-none')}>{children}</div>
    </figure>
  )
}

/** The one screen people can use right here (D-126). */
export function BookingPageDemo() {
  return <Frame live url={`${LINK}/30min`} label="A schedulefa.st booking page to try"><BookingDemo now={Date.now()} /></Frame>
}

const eventTypes = [
  { title: '30-minute meeting', icon: Video, facts: ['30 min', 'Google Meet'] },
  { title: 'Project kickoff', icon: Video, facts: ['45 or 60 min', 'Google Meet'] },
  { title: 'Coffee chat', icon: MapPin, facts: ['45 min', 'In person'] },
  { title: 'Quick question', icon: Phone, facts: ['15 min', 'Phone call'] },
]

export function EventTypesPreview() {
  return (
    <Frame url="schedulefa.st/app/booking-pages" label="The schedulefa.st Event types screen: a list of the kinds of meeting people can book, each with its length, where it happens and a button to copy its link.">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <span className="text-lg font-semibold tracking-tight">Event types</span>
        <UiButton size="sm"><Plus /> New<span className="-ml-0.5 @max-md:hidden"> event type</span></UiButton>
      </div>
      <div className="divide-y">
        {eventTypes.map(({ title, icon: Icon, facts }) => (
          <div key={title} className="flex items-center gap-3.5 px-5 py-4">
            <span className="bg-accent text-primary grid size-10 shrink-0 place-items-center rounded-lg"><Icon className="size-4.5" /></span>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><Dots>{facts}</Dots></div>
            <UiButton variant="outline" size="sm" className="@max-sm:hidden">Copy link</UiButton>
            <span className="text-muted-foreground flex items-center gap-3 @max-md:hidden"><ExternalLink className="size-4" /><Ellipsis className="size-4" /></span>
          </div>
        ))}
      </div>
    </Frame>
  )
}

export function ConfirmationPreview() {
  const { year, month, tuesday } = sampleMonth()
  const at = (hour: number, minute: number) => new Date(Date.UTC(year, month, tuesday, hour, minute))
  return (
    <Frame url={`${LINK}/30min/booked`} label="What a guest sees after booking: the time, the Google Meet link, and a button to reschedule or cancel.">
      <div className="mx-auto grid max-w-md gap-6 p-6 text-sm @md:py-9">
        <StatusHeader as="h2" icon={CircleCheck} tone="success" title="You’re booked">30-minute meeting with {HOST}. A confirmation is on its way to sam.rivera@example.com.</StatusHeader>
        <Details>
          <WhenRow start={at(9, 30)} end={at(10, 0)} timeZone="UTC" zone="Pacific Time" />
          <DetailRow icon={Video} label="Join with Google Meet"><span className="text-primary font-medium break-all">meet.google.com/abc-defg-hij</span></DetailRow>
          <DetailRow icon={CalendarPlus}><p className="text-muted-foreground">You’ll also get an invitation from Google Calendar.</p></DetailRow>
        </Details>
        <UiButton variant="outline" className="justify-self-center">Reschedule or cancel</UiButton>
      </div>
    </Frame>
  )
}

const bookings = [
  { after: 0, time: '9:30 – 10:00 AM', guest: 'Sam Rivera', details: ['30-minute meeting', 'Google Meet'], answer: 'The spring launch' },
  { after: 0, time: '2:00 – 3:00 PM', guest: 'Priya Shah', details: ['Project kickoff', 'Google Meet'], answer: 'Northside Studio, a team of 8' },
  { after: 2, time: '11:00 – 11:30 AM', guest: 'Jonas Weber', details: ['30-minute meeting', 'Google Meet'], answer: 'I’m in Berlin, so mornings suit me best.' },
]

export function BookingsPreview() {
  const { tuesday, format } = sampleMonth()
  return (
    <Frame url="schedulefa.st/app/bookings" label="The schedulefa.st Bookings screen: who’s coming each day, when, what they told you, and a button to join each call.">
      <div className="grid grid-cols-1 gap-5 py-5">
        <p className="px-5 text-lg font-semibold tracking-tight">Bookings</p>
        {[0, 2].map((after) => (
          <div key={after} className="grid gap-2">
            <p className="px-5 text-sm font-semibold">{format(tuesday + after, { weekday: 'long' })} <span className="text-muted-foreground font-normal">{format(tuesday + after, { month: 'short', day: 'numeric' })}</span></p>
            <div className="divide-y border-y">
              {bookings.filter((b) => b.after === after).map((b) => (
                <div key={b.guest} className="flex items-center gap-3 px-5 py-3">
                  <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 @lg:grid-cols-[8.5rem_minmax(0,1fr)]">
                    <p className="@max-lg:text-muted-foreground text-sm tabular-nums">{b.time}</p>
                    <div className="grid min-w-0 gap-0.5">
                      <p className="text-sm font-medium">{b.guest}</p>
                      <Dots>{b.details}</Dots>
                      <p className="text-muted-foreground text-sm">“{b.answer}”</p>
                    </div>
                  </div>
                  <UiButton variant="outline" size="sm"><Video /> Join</UiButton>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Frame>
  )
}
