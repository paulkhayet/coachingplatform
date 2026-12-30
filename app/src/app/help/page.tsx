import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, CalendarCheck, CalendarClock, ChartColumn, CreditCard, Link2, Mail, MousePointerClick, Rocket, UserRound, UsersRound } from 'lucide-react'
import { SearchBox } from '@/components/help/search-box'
import { siteWidth } from '@/components/site-frame'
import { SECTIONS, findGuide, guidePath } from '@/help/guides'
import { SUPPORT } from '@/lib/site'
import { SUPPORT_PATH } from '@/lib/settings-paths'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Help', description: 'How schedulefa.st works, and how to do everything in it, step by step.' }

const icons: Record<string, typeof Rocket> = { 'getting-started': Rocket, guests: UserRound, 'event-types': Link2, availability: CalendarClock, bookings: CalendarCheck, emails: Mail, 'other-ways': MousePointerClick, payments: CreditCard, teams: UsersRound, account: ChartColumn }
const START = ['how-it-works', 'set-up', 'share-your-link']
const link = 'text-primary font-medium underline-offset-4 hover:underline'

/** The help center's home: search, where to start, and every guide by section (D-186). */
export default function HelpPage() {
  const guests = SECTIONS.find((s) => s.guests)
  return (
    <main id="main" className="flex-1">
      <div className="bg-muted/40 border-b">
        <div className={cn(siteWidth, 'grid justify-items-center gap-5 py-12 text-center sm:py-16')}>
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">How can we help?</h1>
          <SearchBox large className="w-full max-w-xl text-left" />
          {guests && <p className="text-muted-foreground text-sm text-pretty">Booked a time with someone? <Link href={`#${guests.id}`} className={link}>Help for guests</Link></p>}
        </div>
      </div>
      <div className={cn(siteWidth, 'py-10 sm:py-14')}>
        <section aria-labelledby="start">
          <h2 id="start" className="text-lg font-semibold tracking-tight">New here? Start with these</h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-3">
            {START.map((name, i) => {
              const { title, description } = findGuide(name)!
              return (
                <li key={name}>
                  <Link href={guidePath(name)} className="bg-card hover:border-primary/40 group/start focus-ring flex h-full gap-3.5 rounded-xl border p-5 shadow-xs transition-colors">
                    <span aria-hidden="true" className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold">{i + 1}</span>
                    <span className="grid content-start gap-1">
                      <span className="flex items-center gap-1.5 font-medium">{title} <ArrowRight aria-hidden="true" className="text-primary size-4 transition-transform group-hover/start:translate-x-0.5" /></span>
                      <span className="text-muted-foreground text-sm text-pretty">{description}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </section>
        <div className="mt-12 gap-x-10 sm:mt-16 sm:columns-2 lg:columns-3 [&>section]:break-inside-avoid">
          {SECTIONS.map((section) => {
            const Icon = icons[section.id]
            return (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-6 pb-10">
                <h2 id={`${section.id}-title`} className="flex items-center gap-2.5 font-semibold tracking-tight">
                  <span aria-hidden="true" className="bg-accent text-primary grid size-8 place-items-center rounded-lg"><Icon className="size-4" /></span> {section.title}
                </h2>
                <p className="text-muted-foreground mt-2 text-sm text-pretty">{section.about}</p>
                <ul className="mt-2 grid text-sm">
                  {section.guides.map((g) => <li key={g.name}><Link href={guidePath(g.name)} className="hover:text-primary focus-ring -mx-1.5 flex min-h-9 items-center rounded-md px-1.5 py-1 underline-offset-4 hover:underline sm:min-h-8">{g.title}</Link></li>)}
                </ul>
              </section>
            )
          })}
        </div>
        <p className="text-muted-foreground border-t pt-8 text-center text-sm text-pretty">Can’t find it? <Link href={SUPPORT_PATH} className={link}>Ask us</Link>. We answer {SUPPORT.reply}.</p>
      </div>
    </main>
  )
}
