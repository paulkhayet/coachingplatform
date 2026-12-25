import Link from 'next/link'
import { ArrowRight, CalendarClock, CalendarX2, Check, ChevronDown, Globe, Link2, MailCheck, Scale, Sparkles, UserRoundPlus, Users } from 'lucide-react'
import { Mark } from '@/components/brand'
import { SiteHeader, siteWidth } from '@/components/site-frame'
import { Button } from '@/components/ui/button'
import { PRO, TEAM, seatsCents } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { cn } from '@/lib/utils'
import { BookingPagePreview, BookingsPreview, ConfirmationPreview, EventTypesPreview } from './product-previews'

// The home page (D-084, D-086): a scheduling link that’s free, or a single payment for Pro (one person) or Team
// (a payment per person). It only promises what works today. It’s made from the same parts as the app and follows
// its light and dark mode (D-117), and nothing on it needs a script.

const steps = [
  { title: 'Set up what people can book.', text: 'A quick call, an hour-long workshop, a coffee. Choose how long it takes, where it happens and how much notice you need. Each one gets its own link.', picture: <EventTypesPreview /> },
  { title: 'They pick a time. You both get the details.', text: 'It goes on your calendar with a Google Meet link, and a confirmation goes to both of you. If plans change, your guest can move or cancel it from that email.', picture: <ConfirmationPreview /> },
  { title: 'Turn up prepared.', text: 'See who’s coming and what they told you, and join the call from the same place.', picture: <BookingsPreview /> },
]

// These lists have to match planLimits in lib/billing/plans.ts, which is what the app allows (D-083, D-086).
const freeIncludes = ['1 active event type', 'Google Calendar and Google Meet', 'Confirmation emails to you and your guests', 'Guests can reschedule or cancel by themselves']
const proIncludes = ['Unlimited event types', 'Charge for bookings with your own Stripe account. We take no cut', 'Reminder emails to guests, when you choose and in your own words', 'Let guests choose how long to book, with a price for each length', 'Your own questions on the booking form', 'Your own color on your booking pages and emails', 'No “Powered by schedulefa.st” on your pages or emails']
const teamIncludes = ['A seat for each person you pay for', 'Event types that go to whoever’s free, or bring several people into one meeting', 'See when everyone on your team is free', 'Add more seats whenever you need them']

/** Creates a business, not a personal page, once they’ve signed up. */
const TEAM_SIGN_UP = `/sign-up?next=${encodeURIComponent('/onboarding?another=1')}`
const EXAMPLE_TEAM = 5

function faqs(price: string, extraPrice: string, googleOpen: boolean): [string, string][] {
  return [
    ['Is it really a single payment?', `Yes. Pro is ${price} once, and a team pays once for each person, plus any sales tax. It’s yours for as long as schedulefa.st is running. There’s no renewal and nothing to cancel. If it isn’t right for you, tell us within 14 days and we’ll refund you.`],
    ['What do I get for free?', 'A booking page with one active event type, your Google Calendar and Google Meet connected, and confirmation emails. Your page says “Powered by schedulefa.st” at the bottom. You can stay on Free for as long as you like.'],
    ['Do my guests need an account?', 'No. They pick a time and type their name and email. Their confirmation has a private link for rescheduling or cancelling.'],
    ['How does it stop double bookings?', 'It only offers times inside your weekly hours when you’re free on every Google calendar you choose to check. It checks again at the moment someone books. We see when you’re busy, never what you’re doing.'],
    ['What if I don’t use Google Meet?', `Use your own Zoom, Teams or other meeting link, take the call by phone, or meet in person.${googleOpen ? '' : ' Google is still reviewing our app, so Google Calendar and Google Meet are opening to everyone gradually. Everything else works today.'}`],
    ['Can I charge for bookings?', 'Yes, with Pro or Team. You connect your own Stripe account, and guests pay by card, in US dollars, when they book. The money goes straight to you. We take no cut, but Stripe charges its usual fees.'],
    ['How does it work for a team?', `Create a business and invite people by email. The first person is ${price} and each one after is ${extraPrice}, paid once. If someone leaves, their seat goes to whoever comes next. An event type can go to whoever’s free, or bring several of you into one meeting at a time that suits everyone.`],
    ['Can I leave whenever I want?', 'Yes. You can download all your bookings as a spreadsheet and delete your account yourself, in Settings.'],
  ]
}

type Icon = React.ComponentType<{ className?: string }>

const section = 'scroll-mt-16 py-16 sm:py-24'

/** What a part of the page is about, its headline and a line or two, side by side where there's room. */
function Heading({ kicker, title, children, centered = false }: { kicker: string; title: string; children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn('grid gap-4', centered ? 'justify-items-center text-center' : 'lg:grid-cols-2 lg:items-end lg:gap-12')}>
      <div className="grid gap-2">
        <p className="text-primary text-sm font-medium">{kicker}</p>
        <h2 className="max-w-[16ch] text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      </div>
      <p className="text-muted-foreground max-w-xl text-pretty sm:text-lg sm:leading-relaxed">{children}</p>
    </div>
  )
}

function Points({ items }: { items: { icon: Icon; title: string; text: string }[] }) {
  return (
    <ul className="mt-10 grid gap-8 sm:mt-14 md:grid-cols-3">
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] content-start gap-x-4 gap-y-1.5 md:grid-cols-1 md:gap-y-3">
          <span aria-hidden="true" className="bg-accent text-primary grid size-10 place-items-center rounded-lg max-md:row-span-2"><Icon className="size-5" /></span>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">{text}</p>
        </li>
      ))}
    </ul>
  )
}

function Plan({ icon: Icon, name, about, price, unit, note, button, href, includes, items, featured = false }: { icon: Icon; name: string; about: string; price: string; unit?: string; note: string; button: string; href: string; includes: string; items: string[]; featured?: boolean }) {
  return (
    <article className={cn('bg-card grid grid-cols-1 content-start gap-6 rounded-2xl border p-6 shadow-xs sm:max-lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:max-lg:gap-8 sm:p-7 lg:row-span-2 lg:grid-rows-subgrid', featured && 'border-primary ring-primary/15 ring-4')}>
      <div className="grid content-start gap-5 lg:grid-rows-[auto_1fr_auto]">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Icon className="text-primary size-5" aria-hidden="true" />
            <h3 className="text-lg font-semibold tracking-tight">{name}</h3>
            {featured && <span className="bg-accent text-accent-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">Pay once, keep it</span>}
          </div>
          <p className="text-muted-foreground text-sm text-pretty">{about}</p>
        </div>
        <div className="grid content-start gap-1">
          <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-4xl font-semibold tracking-tight tabular-nums">{price}</span>{unit && <span className="text-muted-foreground text-sm">{unit}</span>}</p>
          <p className="text-muted-foreground text-sm text-pretty">{note}</p>
        </div>
        <Button asChild size="lg" variant={featured ? 'default' : 'outline'}><Link href={href}>{button}</Link></Button>
      </div>
      <div className="grid content-start gap-3 text-sm max-sm:border-t max-sm:pt-6 lg:border-t lg:pt-6">
        <p className="font-medium">{includes}</p>
        <ul className="grid gap-2.5">{items.map((item) => <li key={item} className="flex gap-2.5"><Check aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" /><span className="text-muted-foreground min-w-0">{item}</span></li>)}</ul>
      </div>
    </article>
  )
}

export function LandingPage() {
  const price = formatCents(PRO.cents)
  const firstPrice = formatCents(TEAM.first.cents)
  const extraPrice = formatCents(TEAM.extra.cents)
  const footerLink = 'hover:text-foreground hover:underline underline-offset-4'
  return (
    <>
      <a href="#main" className="bg-primary text-primary-foreground fixed top-3 left-4 z-50 -translate-y-24 rounded-md px-4 py-2 text-sm font-medium focus:translate-y-0">Skip to content</a>
      <SiteHeader href="#" className="bg-background/90 sticky top-0 z-20 border-b backdrop-blur-md">
        <nav aria-label="Main navigation" className="flex items-center gap-1">
          {[['Features', '#features'], ['How it works', '#how-it-works'], ['Pricing', '#pricing']].map(([label, href]) => (
            <Button key={href} asChild variant="ghost" className="text-muted-foreground hover:text-foreground max-md:hidden"><a href={href}>{label}</a></Button>
          ))}
          <Button asChild variant="ghost" className="max-md:px-3 max-[21rem]:hidden"><Link href="/sign-in">Sign in</Link></Button>
          <Button asChild className="max-md:h-9 max-md:px-3 md:ml-1"><Link href="/sign-up">Get your link</Link></Button>
        </nav>
      </SiteHeader>

      <main id="main">
        <section className={cn(siteWidth, 'pt-14 pb-16 sm:pt-20 sm:pb-24')}>
          <div className="mx-auto grid max-w-2xl justify-items-center gap-6 text-center">
            <p className="bg-accent text-accent-foreground rounded-full px-3.5 py-1 text-sm font-medium">Scheduling without the subscription</p>
            <h1 className="text-[min(2.75rem,12.5vw)] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-6xl">Share your link.<br />Get booked.</h1>
            <p className="text-muted-foreground text-pretty sm:text-lg sm:leading-relaxed">People pick a time when you’re both free. It goes straight on your calendar with a Google Meet link, and nobody has to ask “does Tuesday work?”</p>
            <div className="flex flex-wrap justify-center gap-2.5 max-sm:[&>a]:px-4">
              <Button asChild size="lg"><Link href="/sign-up">Get your free link <ArrowRight aria-hidden="true" /></Link></Button>
              <Button asChild size="lg" variant="outline"><a href="#how-it-works">See how it works</a></Button>
            </div>
            <p className="text-muted-foreground text-sm text-pretty"><span className="text-foreground font-medium">Free to use. Pro is {price} once, not every month.</span><br />No credit card needed. Your guests don’t need an account.</p>
          </div>
          <div className="mx-auto mt-12 max-w-5xl sm:mt-16">
            <BookingPagePreview />
            <p className="text-muted-foreground mt-4 text-center text-xs">A real schedulefa.st booking page, shown with sample details.</p>
          </div>
          <ul aria-label="What schedulefa.st does today" className="text-muted-foreground mt-10 flex flex-wrap justify-center gap-x-6 gap-y-2.5 text-sm">
            {['Google Calendar', 'Google Meet', 'Any time zone', 'Email confirmations', 'Self-service rescheduling'].map((item) => <li key={item} className="flex items-center gap-2"><Check aria-hidden="true" className="text-primary size-4" />{item}</li>)}
          </ul>
        </section>

        <section id="features" className={cn(section, 'border-t')}>
          <div className={siteWidth}>
            <Heading kicker="What it takes off your plate" title="One link instead of six emails.">Put your link in an email or a message, or add the calendar itself to your website. Whoever opens it sees the times you’re really free, picks one, and you’re both set.</Heading>
            <Points items={[
              { icon: CalendarClock, title: 'Only times that suit you', text: 'Set your weekly hours and days off. Anything already on your Google Calendar is blocked, and you can keep gaps between meetings and ask for as much notice as you need.' },
              { icon: MailCheck, title: 'Everything after the booking', text: 'The calendar event, the Google Meet link and the confirmation emails are done for you. When a guest reschedules or cancels, all of it is updated.' },
              { icon: Globe, title: 'Right in every time zone', text: 'Guests see your free times on their own clock, wherever they are. Clock changes in spring and fall are taken care of too.' },
            ]} />
          </div>
        </section>

        <section id="how-it-works" className={cn(section, 'bg-muted/40 border-y')}>
          <div className={siteWidth}>
            <Heading kicker="How it works" title="From link to meeting, in three steps.">Sign up, check your name, link and time zone, and your first event type is ready to share.</Heading>
            <ol className="mt-12 grid gap-14 sm:mt-16 sm:gap-20">
              {steps.map(({ title, text, picture }, i) => (
                <li key={title} className="grid items-center gap-7 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10 lg:gap-16">
                  <div className="grid content-start gap-3">
                    <span aria-hidden="true" className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-full text-sm font-semibold">{i + 1}</span>
                    <h3 className="text-xl font-semibold tracking-tight text-balance">{title}</h3>
                    <p className="text-muted-foreground leading-relaxed text-pretty">{text}</p>
                  </div>
                  {picture}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="teams" className={section}>
          <div className={siteWidth}>
            <Heading kicker="For teams" title="One link for your whole team.">Share a single event type between several people. Guests see every time at least one of you is free, and the booking goes to someone who is.</Heading>
            <Points items={[
              { icon: Scale, title: 'Shared out evenly', text: 'Bookings go around the group, so no one person ends up with all of them. People can have event types of their own as well.' },
              { icon: CalendarX2, title: 'Everyone keeps their own calendar', text: 'Each person sets their hours and connects their Google Calendar. You see when they’re free, never what they’re busy with.' },
              { icon: UserRoundPlus, title: 'Seats you pay for once', text: `The first person is ${firstPrice} and each one after is ${extraPrice}. When someone leaves, their seat is free for the next person.` },
            ]} />
          </div>
        </section>

        <section id="pricing" className={cn(section, 'bg-muted/40 border-y')}>
          <div className={siteWidth}>
            <Heading centered kicker="Pricing" title="Free, or pay once.">There’s no monthly plan. Start free, and pay once if you want more from it, for yourself or your team.</Heading>
            <div className="mt-10 grid gap-5 sm:mt-14 lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:gap-y-0">
              <Plan icon={Link2} name="Free" about="Everything you need to share a link and get booked." price="$0" note="No card needed" button="Get your free link" href="/sign-up" includes="What’s included" items={freeIncludes} />
              <Plan featured icon={Sparkles} name={PRO.name} about="For one person with more than one kind of meeting." price={price} unit="once" note="One payment. It isn’t a subscription." button="Start free, upgrade inside" href="/sign-up" includes="Everything in Free, plus" items={proIncludes} />
              <Plan icon={Users} name={TEAM.name} about="For a business where several people take bookings." price={firstPrice} unit="once, for the first person" note={`Then ${extraPrice} for each person after. A team of ${EXAMPLE_TEAM} pays ${formatCents(seatsCents(0, EXAMPLE_TEAM))}, once.`} button="Set up your team" href={TEAM_SIGN_UP} includes="Everything in Pro, plus" items={teamIncludes} />
            </div>
            <p className="text-muted-foreground mt-6 text-center text-xs">Prices in US dollars, before any sales tax.</p>
          </div>
        </section>

        <section id="questions" className={section}>
          <div className={cn(siteWidth, 'grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16')}>
            <div className="grid content-start gap-2">
              <p className="text-primary text-sm font-medium">Questions</p>
              <h2 className="text-3xl leading-[1.1] font-semibold tracking-tight sm:text-4xl">Good to know.</h2>
              <p className="text-muted-foreground mt-2">Something else on your mind? <Link href="/contact" className="text-primary font-medium underline-offset-4 hover:underline">Ask us</Link>.</p>
            </div>
            <div className="divide-y border-y">
              {faqs(price, extraPrice, process.env.GOOGLE_CALENDAR_OPEN === 'true').map(([q, a]) => (
                <details key={q} className="group">
                  <summary className="hover:text-primary focus-visible:ring-ring/35 flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 font-medium outline-none focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden">
                    {q}<ChevronDown aria-hidden="true" className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open:rotate-180" />
                  </summary>
                  <p className="text-muted-foreground max-w-2xl pb-5 leading-relaxed text-pretty">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={cn(siteWidth, 'pb-16 sm:pb-24')}>
          <div className="bg-accent grid justify-items-center gap-4 rounded-2xl px-6 py-14 text-center sm:py-20">
            <Mark className="text-primary size-11" />
            <h2 className="max-w-[18ch] text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-4xl">Your link could be in your next email.</h2>
            <p className="text-muted-foreground">Sign up, choose your link and share it.</p>
            <Button asChild size="lg" className="mt-2"><Link href="/sign-up">Get your free link <ArrowRight aria-hidden="true" /></Link></Button>
            <p className="text-muted-foreground text-sm">Already have an account? <Link href="/sign-in" className="text-primary font-medium underline-offset-4 hover:underline">Sign in</Link></p>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className={cn(siteWidth, 'text-muted-foreground grid gap-6 py-10 text-sm')}>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3">
            <a href="#features" className={footerLink}>Features</a>
            <a href="#how-it-works" className={footerLink}>How it works</a>
            <a href="#teams" className={footerLink}>For teams</a>
            <a href="#pricing" className={footerLink}>Pricing</a>
            <a href="#questions" className={footerLink}>Questions</a>
            <Link href="/contact" className={footerLink}>Contact</Link>
            <Link href="/sign-in" className={footerLink}>Sign in</Link>
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-6 text-xs">
            <span>© {new Date().getFullYear()} schedulefa.st</span>
            <span className="flex gap-4"><Link href="/privacy" className={footerLink}>Privacy Policy</Link><Link href="/terms" className={footerLink}>Terms of Service</Link></span>
          </div>
        </div>
      </footer>
    </>
  )
}
