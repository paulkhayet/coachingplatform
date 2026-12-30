import { Clock, Copy, CreditCard, LockKeyhole, Ticket, TicketPercent, Video } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Fact } from '@/components/booking/fact'
import { Avatar } from '@/components/ui/avatar'
import { StatusBadge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatCents } from '@/lib/booking/money'
import { cn } from '@/lib/utils'
import { EXAMPLES, sampleMonth } from './sample'

// The ways to be paid (D-183), each with a piece of the real screen: b/[business]/[page] (view.tsx, picker.tsx), o/[token] and
// app/payments (invoices, links, codes). Keep them in step when those change. They're pictures: nothing in them can be pressed.

const COACH = EXAMPLES[1]
const SESSION = COACH.priceCents!
const PACKAGE = { sessions: 6, cents: 48000 }

/** A Button's look, without anything to press. */
const UiButton = ({ children, ...props }: React.ComponentProps<typeof Button>) => <Button asChild {...props}><span>{children}</span></Button>

const Host = () => <div className="flex items-center gap-2"><Avatar name={COACH.host} className="size-7 text-xs" /><span className="text-muted-foreground text-xs font-medium">{COACH.host}</span></div>

function PaidBooking() {
  return (
    <div className="grid gap-4 p-5">
      <Host />
      <p className="text-lg leading-tight font-semibold tracking-tight">{COACH.title}</p>
      <div className="text-muted-foreground grid gap-2 text-sm">
        <Fact icon={Clock}>{COACH.minutes} minutes</Fact>
        <Fact icon={Video}>Google Meet (link sent when you book)</Fact>
        <Fact icon={CreditCard}>{formatCents(SESSION)}, paid when you book</Fact>
      </div>
      <UiButton className="w-full">Continue to pay {formatCents(SESSION)}</UiButton>
    </div>
  )
}

function PackageForSale() {
  return (
    <div className="grid gap-4 p-5">
      <Host />
      <p className="text-lg leading-tight font-semibold tracking-tight">{PACKAGE.sessions} coaching sessions</p>
      <p className="text-xl font-semibold tabular-nums">{formatCents(PACKAGE.cents)}<span className="text-muted-foreground ml-2 text-sm font-normal">{formatCents(PACKAGE.cents / PACKAGE.sessions)} a session</span></p>
      <div className="text-muted-foreground grid gap-2 text-sm"><Fact icon={Ticket}>{PACKAGE.sessions} sessions, booked whenever you like</Fact><Fact icon={Clock}>{COACH.minutes} minutes each</Fact></div>
      <p className="text-muted-foreground flex items-center justify-center gap-1.5 border-t pt-4 text-xs"><LockKeyhole className="size-3.5" /> You pay on Stripe’s secure page.</p>
    </div>
  )
}

function Invoices() {
  const { tuesday, format } = sampleMonth()
  const day = (after: number) => format(tuesday + after, { month: 'short', day: 'numeric' })
  const rows: { to: string; tone: Tone; status: string; facts: string[]; when: string }[] = [
    { to: 'Priya Shah', tone: 'success', status: 'Paid', facts: ['$1,200', 'Spring workshop'], when: `Paid ${day(0)}` },
    { to: 'Jonas Weber', tone: 'info', status: 'Waiting', facts: ['$360', '4 sessions in March'], when: `Due ${day(6)}` },
  ]
  return (
    <div className="divide-y">
      {rows.map((r) => (
        <div key={r.to} className="grid gap-0.5 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{r.to}</span><StatusBadge tone={r.tone}>{r.status}</StatusBadge></div>
          <Dots>{r.facts}</Dots>
          <Dots>{[r.when]}</Dots>
        </div>
      ))}
    </div>
  )
}

function LinksAndCodes() {
  return (
    <div className="divide-y">
      {[['Workshop deposit', '$150', '3 payments'], ['Workbook', '$25', '11 payments']].map(([title, ...facts]) => (
        <div key={title} className="flex items-center gap-3 px-5 py-4">
          <div className="grid min-w-0 flex-1 gap-0.5"><span className="text-sm font-semibold">{title}</span><Dots>{facts}</Dots></div>
          <UiButton variant="outline" size="sm"><Copy /> Copy link</UiButton>
        </div>
      ))}
      <div className="flex items-center gap-3 px-5 py-4">
        <TicketPercent className="text-primary size-5 shrink-0" />
        <div className="grid min-w-0 flex-1 gap-0.5"><span className="text-sm font-semibold">WELCOME10</span><Dots>{['10% off', 'Used 3 times']}</Dots></div>
      </div>
    </div>
  )
}

const ways: { title: string; plan: string; text: string; picture: React.ReactNode; label: string; small?: boolean }[] = [
  { title: 'When they book', plan: 'Every plan', text: 'Put a price on an event type, and clients pay by card as they book. No chasing, and no booking until it’s paid.', picture: <PaidBooking />, label: 'A booking page for a coaching session, with a button to pay $90.' },
  { title: 'Several sessions at once', plan: 'Pro and Team', text: 'Sell a package for one price. Each buyer gets a private link that counts down the sessions they have left.', picture: <PackageForSale />, label: 'A page selling 6 coaching sessions for $480, which is $80 a session.' },
  { title: 'After the work is done', plan: 'Pro and Team', text: 'Send an invoice by email. They pay it online, and you can see at a glance who has and who hasn’t.', small: true, picture: <Invoices />, label: 'A list of invoices: one paid, one waiting.' },
  { title: 'Everything in between', plan: 'Pro and Team', text: 'Payment links for a deposit or anything else that isn’t a booking, and discount codes for regulars and offers.', small: true, picture: <LinksAndCodes />, label: 'Payment links for a $150 deposit and a $25 workbook, and a discount code for 10% off.' },
]

export function WaysToBePaid() {
  return (
    <ul className="mt-10 grid gap-5 sm:mt-12 md:grid-cols-2">
      {ways.map(({ title, plan, text, picture, label, small }) => (
        <li key={title} className="bg-card grid grid-cols-1 grid-rows-[auto_1fr] overflow-hidden rounded-2xl border shadow-xs">
          <div className="grid grid-cols-1 content-start gap-2 p-6 sm:p-7">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', plan === 'Every plan' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground')}>{plan}</span>
            </div>
            <p className="text-muted-foreground text-[0.9375rem] leading-[1.75] text-pretty">{text}</p>
          </div>
          {/* Two pictures are enough to scroll past on a phone. */}
          <div className={cn('bg-muted/60 flex justify-center border-t px-6 pt-6 sm:px-9 sm:pt-8', small && 'max-sm:hidden')}>
            <div role="img" aria-label={label} className="bg-card w-full max-w-sm overflow-hidden rounded-t-xl border border-b-0 shadow-lg shadow-black/5 select-none"><div aria-hidden="true" inert>{picture}</div></div>
          </div>
        </li>
      ))}
    </ul>
  )
}
