import { ArrowRight, CalendarCheck, CalendarClock, CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, Ellipsis, ExternalLink, Globe, Home, Link2, List, LogOut, Plus, Settings, Sun, Video } from 'lucide-react'
import { Logo } from '@/components/brand'
import { Avatar } from '@/components/ui/avatar'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ScaledPreview } from './scaled-preview'

// Real schedulefa.st screens for the landing page, built from the app's own components and layout classes
// with sample people (example.com addresses). Keep them in step when the screens they copy change:
// app/layout.tsx + nav.tsx, app/bookings, app/booking-pages, b/[business]/[page] (+ picker.tsx) and
// b/[business]/[page]/booked. They show a personal account on Pro (D-077, D-083).

/** A Button's look without a <button> element (the landing page styles real buttons its own way). */
function UiButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button asChild {...props}>
      <span>{children}</span>
    </Button>
  )
}

const HOST = 'Alex Morgan'
const LINK = 'schedulefa.st/alex-morgan'

/** Next month, so the sample dates never look old. Its second Tuesday is the day everyone is meeting. */
function sampleMonth(now = new Date()) {
  const [year, month] = [now.getUTCFullYear(), now.getUTCMonth() + 1]
  const blanks = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const format = (day: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(Date.UTC(year, month, day))
  return { blanks, length: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), tuesday: 8 + ((9 - blanks) % 7), format }
}

// ── The app ──────────────────────────────────────────────────────────────────────────────────────────

const navItems = [
  { label: 'Today', icon: Home },
  { label: 'Bookings', icon: CalendarCheck },
  { label: 'Event types', icon: Link2 },
  { label: 'Availability', icon: CalendarClock },
]

function NavRow({ label, icon: Icon, active }: { label: string; icon: typeof Home; active?: boolean }) {
  return <span className={cn('text-sidebar-foreground flex h-8 items-center gap-2.5 rounded-md px-2 text-sm', active && 'bg-sidebar-accent text-sidebar-accent-foreground font-medium')}><Icon className="size-4" /> {label}</span>
}

function AppShell({ active, height, children }: { active: string; height: number; children: React.ReactNode }) {
  return (
    <div className="bg-background text-foreground flex overflow-hidden text-left" style={{ height }}>
      <aside className="bg-sidebar border-sidebar-border flex h-full w-60 shrink-0 flex-col border-r p-3">
        <div className="mb-4 px-1 pt-1"><Logo /></div>
        <div className="flex w-full items-center gap-2.5 rounded-md px-1 py-1">
          <Avatar name={HOST} className="size-8" />
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-sm font-semibold">{HOST}</span>
            <span className="text-muted-foreground truncate text-xs">{LINK}</span>
          </span>
          <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
        </div>
        <div className="mt-5 flex-1"><div className="grid gap-0.5">{navItems.map((it) => <NavRow key={it.label} {...it} active={it.label === active} />)}</div></div>
        <div className="mb-2"><NavRow label="Settings" icon={Settings} /></div>
        <div className="flex items-center gap-2 border-t pt-3">
          <Avatar name={HOST} className="size-7" />
          <div className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-sm font-medium">{HOST}</span>
            <span className="text-muted-foreground truncate text-xs">alex@example.com</span>
          </div>
          <UiButton variant="ghost" size="icon-sm"><LogOut /></UiButton>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/90 flex h-14 shrink-0 items-center gap-2 border-b px-6">
          <span className="text-muted-foreground text-sm">{HOST}</span>
          <div className="ml-auto"><UiButton variant="ghost" size="icon-sm"><Sun /></UiButton></div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-8 py-8">{children}</main>
      </div>
    </div>
  )
}

const bookings = [
  { after: 0, time: '9:30 AM – 10:00 AM', title: '30-minute meeting', guest: 'Sam Rivera', email: 'sam.rivera@example.com', answers: [['What would you like to talk about?', 'The spring launch']] },
  { after: 0, time: '2:00 PM – 3:00 PM', title: 'Project kickoff', guest: 'Priya Shah', email: 'priya.shah@example.com', answers: [['Company', 'Northside Studio'], ['Team size', '6–10']] },
  { after: 2, time: '11:00 AM – 11:30 AM', title: '30-minute meeting', guest: 'Jonas Weber', email: 'jonas.weber@example.com', answers: [], note: 'I’m in Berlin, so mornings suit me best.' },
] as const

export function BookingsPreview() {
  const { tuesday, format } = sampleMonth()
  return (
    <ScaledPreview width={1080} url="schedulefa.st/app/bookings" label="The schedulefa.st Bookings screen: who’s coming, when, what they told you, and a button to join each call.">
      <AppShell active="Bookings" height={700}>
        <div className="grid gap-6">
          <div>
            <div className="text-2xl font-semibold tracking-tight">Bookings</div>
            <p className="text-muted-foreground mt-1 text-sm">What people have booked with you. Times are in your time zone (Pacific Time).</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-muted flex w-fit gap-1 rounded-lg p-1 text-sm">
              {[{ label: 'List', icon: List }, { label: 'Week', icon: CalendarRange }, { label: 'Month', icon: CalendarDays }].map(({ label, icon: Icon }, i) => (
                <span key={label} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5', i ? 'text-muted-foreground' : 'bg-background font-medium shadow-xs')}><Icon className="size-4" /> {label}</span>
              ))}
            </div>
            <div className="flex gap-1 text-sm">
              {['Upcoming', 'Past', 'Cancelled'].map((tab, i) => <span key={tab} className={cn('rounded-md px-3 py-1.5', i ? 'text-muted-foreground' : 'bg-accent text-accent-foreground font-medium')}>{tab}</span>)}
            </div>
          </div>
          <div className="grid gap-3">
            {bookings.map((b) => (
              <Card key={b.guest} className="py-4">
                <CardContent className="flex items-start gap-4">
                  <div className="w-36 shrink-0">
                    <p className="text-sm font-medium">{format(tuesday + b.after, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
                    <p className="text-muted-foreground text-xs">{b.time}</p>
                  </div>
                  <div className="grid min-w-0 flex-1 gap-1">
                    <p className="text-sm font-medium">{b.title} with {b.guest}</p>
                    <p className="text-muted-foreground truncate text-xs">{b.email}</p>
                    {b.answers.map(([q, a]) => <p key={q} className="text-xs"><span className="text-muted-foreground">{q}:</span> {a}</p>)}
                    {'note' in b && <p className="text-muted-foreground text-xs">“{b.note}”</p>}
                    <div className="flex flex-wrap gap-1.5"><Badge variant="outline">On Google Calendar</Badge><Badge variant="outline">Google Meet link sent</Badge></div>
                  </div>
                  <UiButton variant="outline" size="sm"><Video /> Join</UiButton>
                  <UiButton variant="outline" size="sm">View</UiButton>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </AppShell>
    </ScaledPreview>
  )
}

const eventTypes = [
  { title: '30-minute meeting', about: 'A quick call about anything.', minutes: 30, where: 'Google Meet', slug: '30min' },
  { title: 'Project kickoff', about: 'We go through your goals, timeline and budget.', minutes: 60, where: 'Google Meet', slug: 'kickoff' },
  { title: 'Coffee chat', about: 'Good coffee, no slides.', minutes: 45, where: 'In person', slug: 'coffee' },
  { title: 'Phone call', about: 'For anything quick.', minutes: 15, where: 'Phone call', slug: 'phone' },
]

export function EventTypesPreview() {
  return (
    <ScaledPreview width={760} url="schedulefa.st/app/booking-pages" label="The schedulefa.st Event types screen: a card for each kind of meeting, with its length, where it happens and its own link.">
      <div className="bg-background text-foreground grid gap-6 p-6 text-left">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-2xl font-semibold tracking-tight">Event types</div>
            <p className="text-muted-foreground mt-1 text-sm">What people can book with you. Each one has its own link.</p>
          </div>
          <UiButton><Plus /> New event type</UiButton>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {eventTypes.map((e) => (
            <Card key={e.slug} className="gap-4 pb-0">
              <CardHeader className="gap-2">
                <div className="flex items-start justify-between gap-3"><span className="text-base leading-snug font-semibold">{e.title}</span><StatusBadge tone="success">Live</StatusBadge></div>
                <CardDescription>{e.about}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="bg-muted/60 grid grid-cols-2 gap-3 rounded-lg px-3 py-2.5">
                  <div><p className="text-muted-foreground text-xs">Duration</p><p className="mt-0.5 text-sm font-medium">{e.minutes} min</p></div>
                  <div><p className="text-muted-foreground text-xs">Meeting type</p><p className="mt-0.5 text-sm font-medium">{e.where}</p></div>
                </div>
                <p className="text-muted-foreground font-mono text-xs">{LINK}/{e.slug}</p>
              </CardContent>
              <CardFooter className="justify-between gap-2 border-t py-3">
                <UiButton variant="outline" size="sm">Edit <ArrowRight /></UiButton>
                <span className="flex items-center gap-1"><UiButton variant="ghost" size="sm">Open page <ExternalLink /></UiButton><UiButton variant="ghost" size="icon-sm"><Ellipsis /></UiButton></span>
              </CardFooter>
            </Card>
          ))}
        </div>
      </div>
    </ScaledPreview>
  )
}

// ── What guests see ──────────────────────────────────────────────────────────────────────────────────

const times = ['9:00 AM', '9:30 AM', '10:30 AM', '11:00 AM', '1:00 PM', '1:30 PM', '3:00 PM']

export function BookingPagePreview() {
  const { blanks, length, tuesday, format } = sampleMonth()
  const cells = [...Array<null>(blanks).fill(null), ...Array.from({ length }, (_, i) => i + 1)]
  // Weekdays, less a few that are already full.
  const open = (day: number) => ![0, 6].includes((blanks + day - 1) % 7) && day % 9 !== 4
  return (
    <ScaledPreview width={1000} url={`${LINK}/30min`} label="A schedulefa.st booking page: what the meeting is, a month with the free days highlighted, a time zone picker, and the chosen day’s free times.">
      <div className="bg-muted/30 text-foreground px-6 py-10 text-left">
        <div className="bg-card text-card-foreground grid grid-cols-[17rem_1fr] overflow-hidden rounded-xl border shadow-xs">
          <div className="grid content-start gap-3 border-r p-6">
            <div className="flex items-center gap-2.5">
              <Avatar name={HOST} className="size-9 text-sm" />
              <p className="text-muted-foreground text-sm font-medium">{HOST}</p>
            </div>
            <div className="text-2xl font-semibold tracking-tight">30-minute meeting</div>
            <div className="text-muted-foreground grid gap-2 text-sm">
              <span className="flex items-start gap-2"><Clock className="mt-0.5 size-4 shrink-0" /> 30 minutes</span>
              <span className="flex items-start gap-2"><Video className="mt-0.5 size-4 shrink-0" /> Google Meet (link sent when you book)</span>
            </div>
            <p className="text-sm">A quick call about anything. Pick whatever time suits you.</p>
          </div>
          <div className="grid gap-5 p-6">
            <div className="text-lg font-semibold tracking-tight">Select a date & time</div>
            <div className="grid grid-cols-[minmax(0,1fr)_11rem] gap-6">
              <div className="grid content-start gap-5">
                <div className="grid gap-2">
                  <div className="flex items-center justify-between text-sm"><ChevronLeft className="text-muted-foreground size-4" /><span className="font-medium">{format(1, { month: 'long', year: 'numeric' })}</span><ChevronRight className="size-4" /></div>
                  <div className="grid grid-cols-7 text-center text-[0.8rem]">
                    {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => <span key={d} className="text-muted-foreground py-1">{d}</span>)}
                    {cells.map((d, i) => (
                      <span key={i} className="flex h-10 items-center justify-center">
                        {d && <span className={cn('flex size-10 items-center justify-center rounded-full text-sm', d === tuesday ? 'bg-primary text-primary-foreground font-semibold' : open(d) ? 'bg-accent text-accent-foreground font-semibold' : 'text-muted-foreground opacity-50')}>{d}</span>}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <span className="text-sm font-medium">Time zone</span>
                  <span className="border-input flex h-9 w-full max-w-sm items-center gap-2 rounded-md border px-3 text-sm shadow-xs"><Globe className="text-muted-foreground size-4" /> Pacific Time <span className="text-muted-foreground">(10:30am)</span><ChevronDown className="text-muted-foreground ml-auto size-4" /></span>
                </div>
              </div>
              <div className="grid content-start gap-2">
                <p className="mb-1 text-sm font-medium">{format(tuesday, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                {times.map((t) => <span key={t} className="border-primary/40 text-primary flex h-11 items-center justify-center rounded-md border text-sm font-semibold">{t}</span>)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </ScaledPreview>
  )
}

export function ConfirmationPreview() {
  const { tuesday, format } = sampleMonth()
  return (
    <ScaledPreview width={640} url={`${LINK}/30min/booked`} label="What a guest sees after booking: the time, the Google Meet link, and a button to reschedule or cancel.">
      <div className="bg-muted/30 text-foreground p-10 text-left">
        <Card className="mx-auto w-full max-w-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CircleCheck className="text-success size-5" /> You’re booked</CardTitle>
            <CardDescription>30-minute meeting with {HOST}. A confirmation is on its way to sam.rivera@example.com.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <div>
              <p className="font-medium">{format(tuesday, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
              <p className="text-muted-foreground">9:30 AM – 10:00 AM, Pacific Time</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Join with Google Meet</p>
              <span className="text-primary">https://meet.google.com/abc-defg-hij</span>
            </div>
            <UiButton variant="outline" className="justify-self-start">Reschedule or cancel</UiButton>
            <span className="text-primary text-xs">Back to {HOST}</span>
          </CardContent>
        </Card>
      </div>
    </ScaledPreview>
  )
}
