import Link from 'next/link'
import { MARK_VIEWBOX, MarkPaths } from '@/components/brand'
import { SiteNav, WorkflowTabs, type FlowTab } from './interactive'
import { BookingPagePreview, BookingsPreview, ConfirmationPreview, EventTypesPreview } from './product-previews'
import { PRO } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import '@/app/landing.css'

// The marketing home page (D-084): a scheduling link for one person, free or Pro for a single payment. It
// only promises what works today. Product images are the real screens (product-previews.tsx).

function BrandMark({ className }: { className: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden="true">
      <MarkPaths />
    </svg>
  )
}

function Brand() {
  return (
    <a className="brand" href="#" aria-label="schedulefa.st home">
      <BrandMark className="brand-mark" />
      <span className="brand-wordmark">schedulefa.st</span>
    </a>
  )
}

const Icon = ({ id, className }: { id: string; className?: string }) => (
  <svg className={className}>
    <use href={`#${id}`} />
  </svg>
)

function SvgLibrary() {
  return (
    <svg className="svg-library" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <symbol id="arrow-up-right" viewBox="0 0 24 24"><path d="M5 19 19 5M5 5h14v14" /></symbol>
      <symbol id="check" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></symbol>
      <symbol id="sparkles" viewBox="0 0 24 24"><path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6ZM20 2v4m-2-2h4" /></symbol>
      <symbol id="link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 4a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" /></symbol>
      <symbol id="chevron" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5" /></symbol>
    </svg>
  )
}

const flows: FlowTab[] = [
  {
    id: 'flow-set-up',
    title: 'Set up what people can book.',
    summary: 'A quick call, an hour-long workshop, a coffee. Choose how long it takes, where it happens and how much notice you need. Each one gets its own link.',
    panel: <EventTypesPreview />,
  },
  {
    id: 'flow-booked',
    title: 'They pick a time. You both get the details.',
    summary: 'It goes on your calendar with a Google Meet link, and a confirmation goes to both of you. If plans change, your guest can move or cancel it from that email.',
    panel: <ConfirmationPreview />,
  },
  {
    id: 'flow-ready',
    title: 'Turn up prepared.',
    summary: 'See who’s coming and what they told you, and join the call from the same place.',
    panel: <BookingsPreview />,
  },
]

// Both lists have to match planLimits in lib/billing/plans.ts, which is what the app allows (D-083).
const freeIncludes = ['1 active event type', 'Google Calendar and Google Meet', 'Confirmation emails to you and your guests', 'Guests can reschedule or cancel by themselves']
const proIncludes = ['Unlimited event types', 'Reminder emails to guests the day before', 'Your own questions on the booking form', 'No “Powered by schedulefa.st” on your pages or emails']

function faqs(price: string, googleOpen: boolean): [string, string][] {
  return [
    ['Is Pro really a single payment?', `Yes. You pay ${price} once, plus any sales tax. Pro then stays on your account for as long as schedulefa.st is running. There’s no renewal and nothing to cancel.`],
    ['What do I get for free?', 'A booking page with one active event type, your Google Calendar and Google Meet connected, and confirmation emails. Your page says “Powered by schedulefa.st” at the bottom. You can stay on Free for as long as you like.'],
    ['Do my guests need an account?', 'No. They pick a time and type their name and email. Their confirmation has a private link for rescheduling or cancelling.'],
    ['How does it stop double bookings?', 'It only offers times inside your weekly hours when you’re free on every Google calendar you choose to check. It checks again at the moment someone books. We see when you’re busy, never what you’re doing.'],
    ['What if I don’t use Google Meet?', `Use your own Zoom, Teams or other meeting link, take the call by phone, or meet in person.${googleOpen ? '' : ' Google is still reviewing our app, so Google Calendar and Google Meet are opening to everyone gradually. Everything else works today.'}`],
    ['Can I use it with a team?', 'schedulefa.st is made for one person at a time right now. If you want shared scheduling for a team, tell us what you need through the contact page.'],
    ['Can I leave whenever I want?', 'Yes. You can download all your bookings as a spreadsheet and delete your account yourself, in Settings.'],
  ]
}

export function LandingPage() {
  const price = formatCents(PRO.cents)
  return (
    <div className="lp">
      <a className="skip-link" href="#main">Skip to content</a>
      <SvgLibrary />

      <header className="site-header">
        <div className="nav-wrap lp-container">
          <Brand />
          <SiteNav />
        </div>
      </header>

      <main id="main">
        <section className="hero lp-container">
          <div className="eyebrow"><span className="status-dot"></span> SCHEDULING WITHOUT THE SUBSCRIPTION</div>
          <h1>Share your link.<br /> <span>Get booked.</span></h1>
          <p className="hero-copy">People pick a time when you’re both free. It goes straight on your calendar with a Google Meet link, and nobody has to ask “does Tuesday work?”</p>
          <div className="hero-actions">
            <Link className="button" href="/sign-up">Get your free link <Icon id="arrow-up-right" className="icon" /></Link>
            <a className="text-link" href="#how-it-works">See how it works <span aria-hidden="true">→</span></a>
          </div>
          <p className="hero-note">Free to use. Pro is {price} once, not every month.<span>No credit card needed · Your guests don’t need an account</span></p>

          <div className="product-scene">
            <BookingPagePreview />
          </div>
          <p className="preview-caption">A real schedulefa.st booking page, shown with sample details.</p>
          <div className="coverage-strip" aria-label="What schedulefa.st does today"><span>Google Calendar</span><span>Google Meet</span><span>Any time zone</span><span>Email confirmations</span><span>Self-service rescheduling</span></div>
        </section>

        <section className="intro-section lp-container" id="features">
          <div className="section-kicker">WHAT IT TAKES OFF YOUR PLATE</div>
          <div className="intro-grid">
            <h2>One link instead of<br />six emails.</h2>
            <p>Put your link in an email, a message or your website. Whoever opens it sees the times you’re really free, picks one, and you’re both set.</p>
          </div>
          <div className="benefit-row">
            <div><span className="benefit-number">01</span><h3>Only times that suit you</h3><p>Set your weekly hours and days off. Anything already on your Google Calendar is blocked, and you can keep gaps between meetings and ask for as much notice as you need.</p></div>
            <div><span className="benefit-number">02</span><h3>Everything after the booking</h3><p>The calendar event, the Google Meet link and the confirmation emails are done for you. When a guest reschedules or cancels, all of it is updated.</p></div>
            <div><span className="benefit-number">03</span><h3>Right in every time zone</h3><p>Guests see your free times on their own clock, wherever they are. Clock changes in spring and fall are taken care of too.</p></div>
          </div>
        </section>

        <section className="workflow-section" id="how-it-works">
          <div className="lp-container">
            <div className="workflow-heading">
              <div><div className="section-kicker">HOW IT WORKS</div><h2>From link to meeting,<br />in three steps.</h2></div>
              <p>Sign up, check your name, link and time zone, and your first event type is ready to share.</p>
            </div>
            <WorkflowTabs tabs={flows} />
          </div>
        </section>

        <section className="pricing-section" id="pricing">
          <div className="lp-container">
            <div className="pricing-heading">
              <div className="section-kicker">PRICING</div>
              <h2>Free, or pay once.</h2>
              <p>There’s no monthly plan. Start free, and get Pro if you want more from it.</p>
            </div>
            <div className="pricing-grid">
              <article className="price-card">
                <div className="plan-heading"><Icon id="link" className="icon plan-icon" /><h3>Free</h3></div>
                <p className="plan-description">Everything you need to share a link and get booked.</p>
                <div className="price"><span>$</span><strong>0</strong></div>
                <p className="billing-note">No card needed</p>
                <Link className="button price-button button-outline" href="/sign-up">Get your free link <Icon id="arrow-up-right" className="icon" /></Link>
                <div className="plan-includes"><b>What’s included</b><ul>{freeIncludes.map((item) => <li key={item}>{item}</li>)}</ul></div>
              </article>
              <article className="price-card featured">
                <div className="plan-ribbon">PAY ONCE, KEEP IT</div>
                <div className="plan-heading"><Icon id="sparkles" className="icon plan-icon" /><h3>{PRO.name}</h3></div>
                <p className="plan-description">For more than one kind of meeting.</p>
                <div className="price"><span>$</span><strong>{price.replace('$', '')}</strong><span>once</span></div>
                <p className="billing-note">One payment. It isn’t a subscription.</p>
                <Link className="button price-button" href="/sign-up">Start free, upgrade inside <Icon id="arrow-up-right" className="icon" /></Link>
                <div className="plan-includes"><b>Everything in Free, plus</b><ul>{proIncludes.map((item) => <li key={item}>{item}</li>)}</ul></div>
              </article>
            </div>
            <p className="pricing-footnote">Price in US dollars, before any sales tax.</p>
          </div>
        </section>

        <section className="faq-section lp-container" id="questions">
          <div><div className="section-kicker">QUESTIONS</div><h2>Good to know.</h2><p>Something else on your mind? <Link href="/contact" className="inline-link">Ask us</Link>.</p></div>
          <div className="faq-list">
            {faqs(price, process.env.GOOGLE_CALENDAR_OPEN === 'true').map(([q, a]) => (
              <details key={q}><summary>{q}<Icon id="chevron" /></summary><p>{a}</p></details>
            ))}
          </div>
        </section>

        <section className="final-cta lp-container">
          <BrandMark className="cta-mark" />
          <h2>Your link could be in<br />your next email.</h2>
          <p>Sign up, choose your link and share it.</p>
          <Link className="button button-lime" href="/sign-up">Get your free link <Icon id="arrow-up-right" className="icon" /></Link>
          <span className="cta-note">Already have an account? <Link href="/sign-in">Sign in</Link></span>
        </section>
      </main>

      <footer className="site-footer lp-container">
        <div><Brand /><p>Share your link. Get booked.</p></div>
        <div className="footer-links">
          <a href="#how-it-works">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#questions">Questions</a>
          <Link href="/contact">Contact</Link>
          <Link href="/sign-in">Sign in</Link>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} schedulefa.st</span>
          <span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link></span>
          <a href="#">Back to top ↑</a>
        </div>
      </footer>
    </div>
  )
}
