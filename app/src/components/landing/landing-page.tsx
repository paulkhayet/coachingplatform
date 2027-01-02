import Link from 'next/link'
import { BadgeCheck, CalendarClock, CalendarX2, Check, ChevronDown, FileDown, Globe, Link2, MailCheck, MessageCircle, Pointer, Scale, Sparkles, Undo2, UserRoundPlus, Users } from 'lucide-react'
import { Mark } from '@/components/brand'
import { DocsMenu } from '@/components/help/docs-menu'
import { SiteHeader, homeWidth } from '@/components/site-frame'
import { Button } from '@/components/ui/button'
import { CLIENT_LINKS, FREE_FEE_PERCENT, PRO, TEAM } from '@/lib/billing/plans'
import { CHECKOUT_PATH, checkoutPath } from '@/lib/billing/wanted-plan'
import { formatCents } from '@/lib/booking/policy'
import { PAYMENTS_WHERE } from '@/lib/payments'
import { HELP_PATH } from '@/lib/settings-paths'
import { SUPPORT } from '@/lib/site'
import { cn } from '@/lib/utils'
import { ClaimLink } from './claim-link'
import { DemoExamples } from './demo-examples'
import { WaysToBePaid } from './paid'
import { PlanPrice } from './plan-price'
import { Savings } from './savings'
import { TeamPrice } from './team-price'
import { BookingsPreview, ConfirmationPreview, EventTypesPreview } from './product-previews'

// The home page (D-084, D-086): a scheduling link that’s free, or a single payment for Pro (one person) or Team
// (a payment per person). It only promises what works today. It’s made from the same parts as the app and follows
// its light and dark mode (D-117). Only trying the booking page, checking a link and choosing a team's size need a script; without one they're examples, and the link still goes to sign-up (D-183). Pro and Team are bought from here (D-190). Its type, buttons and spacing are bigger than
// the app's, the sizes the first home page had (D-121).

const steps = [
  { title: 'Set up what people can book.', text: 'A quick call, an hour-long workshop, a coffee. Choose how long it takes, where it happens and how much notice you need. Each one gets its own link.', picture: <EventTypesPreview /> },
  { title: 'They pick a time. You both get the details.', text: 'It goes on your calendar with a Google Meet link, and a confirmation goes to both of you. If plans change, your guest can move or cancel it from that email.', picture: <ConfirmationPreview /> },
  { title: 'Turn up prepared.', text: 'See who’s coming and what they told you, and join the call from the same place.', picture: <BookingsPreview /> },
]

// Only what everyone can use now is promised here.
const ZOOM_OPEN = process.env.ZOOM_OPEN === 'true'

// These lists have to match planLimits in lib/billing/plans.ts, which is what the app allows (D-083, D-086).
const freeIncludes = ['1 active event type', 'Google Calendar and Google Meet', 'Confirmation emails to you and your guests', 'Guests can reschedule or cancel by themselves', 'Your own questions on the booking form', `Charge for bookings with your own US Stripe account. We keep ${FREE_FEE_PERCENT}%`]
const proIncludes = ['Unlimited event types', `No ${FREE_FEE_PERCENT}% fee on what your guests pay you`, ...(ZOOM_OPEN ? ['Connect Zoom, and each booking gets its own meeting link'] : []), 'Reminders and other emails to guests, when you choose and in your own words', 'Let guests choose how long to book, with a price for each length', 'Packages, payment links, invoices and discount codes', `One-off meetings, ${CLIENT_LINKS ? 'client links, ' : ''}and polls to find a time`, 'Contacts, with your private notes', 'Analytics, and webhooks for your own software', 'Weekly and monthly limits, and your own cancellation policy', 'Your own color, and no “Powered by schedulefa.st”']
const teamIncludes = ['A seat for each person you pay for', 'Event types that go to whoever’s free, let guests choose a person, or bring several people into one meeting', 'Groups, each with its own booking page and administrator', 'Templates: set an event type up once and give it to everyone', 'Forms that ask a few questions and send each guest to the right person', 'See when everyone on your team is free', 'Add more seats whenever you need them']

const EXAMPLE_TEAM = 5
/** As in the terms, under Refunds. */
const REFUND_DAYS = 14

/** Each question, its answer, and the guide that says more, by name. */
function faqs(price: string, extraPrice: string, googleOpen: boolean): [string, string, { guide: string; label: string }?][] {
  return [
    ['Is it really a single payment?', `Yes. Pro is ${price} once, and a team pays once for each person, plus any sales tax. It’s yours for as long as schedulefa.st is running. There’s no renewal and nothing to cancel. If it isn’t right for you, tell us within ${REFUND_DAYS} days and we’ll refund you.`],
    ['What do I get for free?', 'A booking page with one active event type and your own questions for guests, Google Calendar and Google Meet connected, and confirmation emails. Your page says “Powered by schedulefa.st” at the bottom. You can stay on Free for as long as you like.', { guide: 'plans', label: 'Compare the plans' }],
    ['Do my guests need an account?', 'No. They pick a time and type their name and email. Their confirmation has a private link for rescheduling or cancelling.'],
    ['How does it stop double bookings?', 'It only offers times inside your weekly hours when you’re free on every calendar you choose to check. You can connect up to six Google accounts. It checks again at the moment someone books. We see when you’re busy, never what you’re doing.', { guide: 'double-bookings', label: 'More about double bookings' }],
    ['What if I don’t use Google Meet?', `${ZOOM_OPEN ? 'With Pro or Team, connect Zoom and each booking gets its own Zoom link. On any plan, you can use your own Teams, Zoom or other meeting link, take the call by phone, or meet in person.' : 'Use your own Zoom, Teams or other meeting link, take the call by phone, or meet in person.'}${googleOpen ? '' : ' Google is still reviewing our app, so Google Calendar and Google Meet are opening to everyone gradually. Everything else works today.'}`, { guide: 'where-you-meet', label: 'Every way to meet' }],
    ['Can I charge for bookings?', `Yes, on every plan. ${PAYMENTS_WHERE} You connect your own Stripe account, and guests pay by card, in US dollars, when they book. The money goes straight to you. On Free we keep ${FREE_FEE_PERCENT}% of each payment, and with Pro or Team we keep nothing. Stripe charges its usual fees either way. Pro and Team can also sell several sessions at once, take a payment without a booking, send invoices and give discount codes.`, { guide: 'charge-for-a-booking', label: 'How to charge for a booking' }],
    ['How does it work for a team?', `Create a business and invite people by email. The first person is ${price} and each one after is ${extraPrice}, paid once. If someone leaves, their seat goes to whoever comes next. If you start on your own, you can upgrade to a team later: you keep your link and event types, and Pro counts as the first person. An event type can go to whoever’s free, let guests choose who they meet, or bring several of you into one meeting at a time that suits everyone. You can also sort people into groups, set an event type up once for all of them, and ask guests a few questions to find them the right person.`, { guide: 'start-a-team', label: 'How to start a team' }],
    ['Can I leave whenever I want?', 'Yes. You can download all your bookings as a spreadsheet and delete your account yourself, in Settings.', { guide: 'your-data', label: 'What happens when you leave' }],
  ]
}

const planNote = 'text-muted-foreground text-sm leading-[1.7] text-pretty'

type Icon = React.ComponentType<{ className?: string }>

const section = 'scroll-mt-17.5 py-15 md:scroll-mt-20 sm:py-22'
const headline = 'text-[min(2.125rem,9.2vw)] leading-[1.16] font-[620] tracking-[-0.04em] sm:text-[2.4375rem] lg:text-[2.75rem]'

/** What a part of the page is about, its headline and a line or two, side by side where there's room. */
function Heading({ kicker, title, children, centered = false }: { kicker: string; title: React.ReactNode; children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn('grid grid-cols-1 gap-5', centered ? 'justify-items-center text-center' : 'lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-20')}>
      <div className="grid gap-4">
        <p className="text-primary text-sm font-medium">{kicker}</p>
        <h2 className={headline}>{title}</h2>
      </div>
      <p className="text-muted-foreground max-w-xl leading-[1.8] text-pretty">{children}</p>
    </div>
  )
}

function Points({ items }: { items: { icon: Icon; title: string; text: React.ReactNode }[] }) {
  return (
    <ul className="mt-10 grid gap-8 sm:mt-16 md:grid-cols-3 md:gap-8 lg:gap-11">
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] content-start gap-x-4 gap-y-2 md:grid-cols-1">
          <span aria-hidden="true" className="bg-accent text-primary grid size-10 place-items-center rounded-lg max-md:row-span-2"><Icon className="size-5" /></span>
          <h3 className="text-[1.0625rem] font-semibold tracking-tight md:mt-2">{title}</h3>
          <p className="text-muted-foreground text-[0.9375rem] leading-[1.8] text-pretty">{text}</p>
        </li>
      ))}
    </ul>
  )
}

/** Where they decide, not only in the questions further down (D-183). It's in the terms. */
const Refund = () => <p className="flex items-center gap-2 text-sm font-medium"><Undo2 aria-hidden="true" className="text-primary size-4 shrink-0" /> Full refund within {REFUND_DAYS} days</p>

function Plan({ icon: Icon, name, about, children, button, href, includes, items, featured = false }: { icon: Icon; name: string; about: string; /** The price, and a line about it. */ children: React.ReactNode; button: string; /** Leave it out when what's chosen in the card goes along: the card is then a form, which works without a script. */ href?: string; includes: string; items: string[]; featured?: boolean }) {
  const Top = href ? 'div' : 'form'
  return (
    <article className={cn('bg-card grid grid-cols-1 content-start gap-6 rounded-2xl border p-7 shadow-xs sm:max-lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:max-lg:gap-8 sm:px-7.5 sm:py-8 lg:row-span-2 lg:grid-rows-subgrid', featured && 'border-primary ring-primary/15 ring-4')}>
      <Top action={href ? undefined : CHECKOUT_PATH} className="grid grid-cols-1 content-start gap-5 lg:grid-rows-[auto_1fr_auto]">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Icon className="text-primary size-5.5" aria-hidden="true" />
            <h3 className="text-2xl font-semibold tracking-tight">{name}</h3>
            {featured && <span className="bg-accent text-accent-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">Pay once, keep it</span>}
          </div>
          <p className="text-muted-foreground text-sm leading-[1.7] text-pretty">{about}</p>
        </div>
        <div className="grid grid-cols-1 content-start gap-3">{children}</div>
        <Button asChild={Boolean(href)} size="lg" variant={featured ? 'default' : 'outline'} className="h-12">{href ? <Link href={href}>{button}</Link> : button}</Button>
      </Top>
      <div className="grid grid-cols-1 content-start gap-5 text-sm max-sm:border-t max-sm:pt-6 lg:border-t lg:pt-6">
        <p className="font-medium">{includes}</p>
        <ul className="grid gap-3">{items.map((item) => <li key={item} className="flex gap-2.5 leading-[1.7]"><Check aria-hidden="true" className="text-primary mt-1 size-4 shrink-0" /><span className="text-muted-foreground min-w-0">{item}</span></li>)}</ul>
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
      <SiteHeader home href="#" className="bg-background/90 sticky top-0 z-20 border-b backdrop-blur-md">
        <nav aria-label="Main navigation" className="relative flex items-center gap-0.5 sm:gap-1">
          {/* A tablet has no room for all of them. How it works is in the footer too. */}
          {[['Features', '#features', 'max-md:hidden'], ['How it works', '#how-it-works', 'max-lg:hidden'], ['Pricing', '#pricing', 'max-md:hidden']].map(([label, href, hidden]) => (
            <Button key={href} asChild variant="ghost" className={cn('text-muted-foreground hover:text-foreground md:max-lg:px-3', hidden)}><a href={href}>{label}</a></Button>
          ))}
          <DocsMenu className="max-md:hidden" />
          <Button asChild variant="ghost" className="px-2.5 max-[22.4rem]:hidden sm:px-3 lg:px-4"><Link href="/sign-in">Sign in</Link></Button>
          <Button asChild className="max-md:h-10 max-md:px-3 max-[23rem]:px-2.5 md:ml-2 md:h-11 md:px-5"><Link href="/sign-up">Get your link</Link></Button>
        </nav>
      </SiteHeader>

      <main id="main">
        <section className={cn(homeWidth, 'pt-10 pb-15 sm:pt-15 sm:pb-22 lg:pt-18')}>
          <div className="mx-auto grid max-w-3xl justify-items-center text-center">
            <p className="bg-accent text-accent-foreground rounded-full px-3.5 py-1 text-sm font-medium">Scheduling without the subscription</p>
            <h1 className="mt-6 text-[clamp(2.25rem,10vw,3rem)] leading-[1.08] font-[650] tracking-[-0.052em] sm:text-[3.625rem] lg:text-[clamp(4rem,5.2vw,4.5rem)]">Share your link.<br />Get booked.</h1>
            <p className="text-muted-foreground mt-6 max-w-[41.5rem] leading-[1.75] text-pretty sm:text-lg sm:leading-[1.75]">For coaches, tutors, consultants and anyone else who meets with clients. They pick a time when you’re both free, and it goes straight on your calendar with a Google Meet link.</p>
            <ClaimLink className="mt-8" />
            <p className="text-muted-foreground mt-3 text-[0.8125rem] leading-[1.7] text-pretty"><span className="text-foreground font-medium">Free to use. Pro is {price} once, not every month.</span><br />No credit card needed. Your guests don’t need an account.</p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-5 sm:mt-12">
            {/* Above it, because it looks like a picture until you know (D-149). */}
            <div className="grid justify-items-center gap-1 text-center">
              <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Pointer aria-hidden="true" className="text-primary size-5" /> Try it yourself</h2>
              <p className="text-muted-foreground text-sm leading-[1.7] text-pretty">Choose what you do, then pick a day and a time the way your clients will. Nothing gets booked or sent.</p>
            </div>
            <DemoExamples now={Date.now()} />
          </div>
          <ul aria-label="What schedulefa.st does today" className="text-muted-foreground mt-9 flex flex-wrap justify-center gap-x-7.5 gap-y-3 text-[0.8125rem] font-medium">
            {['Google Calendar', 'Google Meet', 'Any time zone', 'Email confirmations', 'Self-service rescheduling'].map((item) => <li key={item} className="flex items-center gap-2"><Check aria-hidden="true" className="text-primary size-4" />{item}</li>)}
          </ul>
        </section>

        <section id="features" className={cn(section, 'border-t')}>
          <div className={homeWidth}>
            <Heading kicker="What it takes off your plate" title={<>One link instead of<br />six emails.</>}>Put your link in an email or a message, or add the calendar itself to your website. Whoever opens it sees the times you’re really free, picks one, and you’re both set.</Heading>
            <Points items={[
              { icon: CalendarClock, title: 'Only times that suit you', text: 'Set your weekly hours and days off. Anything already on your calendar is blocked, and you can keep gaps between meetings and ask for as much notice as you need.' },
              { icon: MailCheck, title: 'Everything after the booking', text: 'The calendar event, the Google Meet link and the confirmation emails are done for you. When a guest reschedules or cancels, all of it is updated.' },
              { icon: Globe, title: 'Right in every time zone', text: 'Guests see your free times on their own clock, wherever they are. Clock changes in spring and fall are taken care of too.' },
            ]} />
          </div>
        </section>

        <section id="how-it-works" className={cn(section, 'bg-muted/40 border-y')}>
          <div className={homeWidth}>
            <Heading kicker="How it works" title={<>From link to meeting,<br />in three steps.</>}>Sign up, check your name, link and time zone, and your first event type is ready to share.</Heading>
            <ol className="mt-12 grid gap-14 sm:mt-14 sm:gap-18">
              {steps.map(({ title, text, picture }, i) => (
                <li key={title} className="grid items-center gap-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-10 lg:gap-17">
                  <div className="grid grid-cols-1 content-start gap-3">
                    <span aria-hidden="true" className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-full text-sm font-semibold">{i + 1}</span>
                    <h3 className="text-lg font-semibold tracking-tight text-balance">{title}</h3>
                    <p className="text-muted-foreground max-w-md text-[0.9375rem] leading-[1.8] text-pretty">{text}</p>
                  </div>
                  {picture}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="getting-paid" className={section}>
          <div className={homeWidth}>
            <Heading kicker="Getting paid" title={<>Get paid when<br />they book you.</>}>Connect your own Stripe account and the money goes straight to you, in US dollars. We keep {FREE_FEE_PERCENT}% on Free and nothing on Pro or Team. Stripe charges its usual fees. {PAYMENTS_WHERE}</Heading>
            <WaysToBePaid />
          </div>
        </section>

        <section id="teams" className={cn(section, 'border-t')}>
          <div className={homeWidth}>
            <Heading kicker="For teams" title={<>One link for<br />your whole team.</>}>Share a single event type between several people. Guests see every time at least one of you is free, and the booking goes to someone who is.</Heading>
            <Points items={[
              { icon: Scale, title: 'Shared out evenly', text: 'Bookings go around the group, so no one person ends up with all of them. People can have event types of their own as well.' },
              { icon: CalendarX2, title: 'Everyone keeps their own calendar', text: 'Each person sets their hours and connects their Google Calendar. You see when they’re free, never what they’re busy with.' },
              { icon: UserRoundPlus, title: 'Seats you pay for once', text: `The first person is ${firstPrice} and each one after is ${extraPrice}. When someone leaves, their seat is free for the next person.` },
            ]} />
          </div>
        </section>

        <section id="pricing" className={cn(section, 'bg-muted/40 border-y')}>
          <div className={homeWidth}>
            <Heading centered kicker="Pricing" title="Free, or pay once.">There’s no monthly plan. Start free, and pay once if you want more from it, for yourself or your team.</Heading>
            <div className="mt-10 grid gap-5 sm:mt-12 lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:gap-y-0">
              <Plan icon={Link2} name="Free" about="Everything you need to share a link and get booked." button="Get your free link" href="/sign-up" includes="What’s included" items={freeIncludes}>
                <PlanPrice price="$0" />
                <p className={planNote}>No card needed</p>
              </Plan>
              <Plan featured icon={Sparkles} name={PRO.name} about="For one person with more than one kind of meeting." button={`Get ${PRO.name}`} href={checkoutPath({ plan: 'pro' })} includes="Everything in Free, plus" items={proIncludes}>
                <PlanPrice price={price} unit="once" />
                <p className={planNote}>One payment. It isn’t a subscription.</p>
                <Refund />
              </Plan>
              <Plan icon={Users} name={TEAM.name} about="For a business where several people take bookings." button={`Get ${TEAM.name}`} includes="Everything in Pro, plus" items={teamIncludes}>
                <TeamPrice start={EXAMPLE_TEAM} />
                <Refund />
              </Plan>
            </div>
            <p className="text-muted-foreground mt-6 text-center text-xs">Prices in US dollars, before any sales tax. {PAYMENTS_WHERE}</p>
            <Savings />
            <Points items={[
              { icon: BadgeCheck, title: 'Yours once you’ve paid', text: 'No renewal and nothing to cancel. Pro and Team stay on your account for as long as schedulefa.st is running, and if it ever closed you’d hear at least 60 days before.' },
              { icon: FileDown, title: 'Your bookings stay yours', text: 'Download all of them as a spreadsheet, or delete your account and everything in it, whenever you like. You don’t have to ask us.' },
              { icon: MessageCircle, title: 'You talk to the person who makes it', text: <>schedulefa.st is built and run by one person, who answers every message {SUPPORT.reply}. <Link href="/contact" className="text-primary font-medium underline-offset-4 hover:underline">Say hello</Link></> },
            ]} />
          </div>
        </section>

        <section id="questions" className={section}>
          <div className={cn(homeWidth, 'grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-20')}>
            <div className="grid content-start gap-4">
              <p className="text-primary text-sm font-medium">Questions</p>
              <h2 className={headline}>Good to know.</h2>
              <p className="text-muted-foreground mt-1 leading-[1.8]">Something else on your mind? <Link href="/contact" className="text-primary font-medium underline-offset-4 hover:underline">Ask us</Link>.</p>
            </div>
            <div className="divide-y border-y">
              {faqs(price, extraPrice, process.env.GOOGLE_CALENDAR_OPEN === 'true').map(([q, a, more]) => (
                <details key={q} className="group">
                  <summary className="hover:text-primary flex cursor-pointer list-none items-center justify-between gap-5 rounded-md py-5.5 font-medium [&::-webkit-details-marker]:hidden focus-ring">
                    {q}<ChevronDown aria-hidden="true" className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 group-open:rotate-180" />
                  </summary>
                  <p className="text-muted-foreground pr-5 pb-6 text-[0.9375rem] leading-[1.8] text-pretty">{a}{more && <>{' '}<Link href={`${HELP_PATH}/${more.guide}`} className="text-primary font-medium underline-offset-4 hover:underline">{more.label}</Link>.</>}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={cn(homeWidth, 'pb-15 sm:pb-22')}>
          <div className="bg-accent grid justify-items-center rounded-2xl px-6 py-12 text-center sm:px-11 sm:py-16">
            <Mark className="text-primary size-11" />
            <h2 className={cn(headline, 'mt-6 lg:text-[2.875rem]')}>Your next client<br />is one link away.</h2>
            <p className="text-muted-foreground mt-5 leading-[1.8]">Choose your link, sign up and start taking bookings.</p>
            <ClaimLink className="mt-7" />
            <p className="text-muted-foreground mt-4 text-[0.8125rem]">Already have an account? <Link href="/sign-in" className="text-primary font-medium underline-offset-4 hover:underline">Sign in</Link></p>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className={cn(homeWidth, 'text-muted-foreground grid gap-6 py-10 text-sm')}>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3">
            <a href="#features" className={footerLink}>Features</a>
            <a href="#how-it-works" className={footerLink}>How it works</a>
            <a href="#getting-paid" className={footerLink}>Getting paid</a>
            <a href="#teams" className={footerLink}>For teams</a>
            <a href="#pricing" className={footerLink}>Pricing</a>
            <a href="#questions" className={footerLink}>Questions</a>
            <Link href={HELP_PATH} className={footerLink}>Documentation</Link>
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
