import { CalendarCheck, CalendarClock, ChartColumn, CreditCard, Link2, Mail, MousePointerClick, Rocket, UserRound, UsersRound } from 'lucide-react'

const icons: Record<string, typeof Rocket> = { 'getting-started': Rocket, guests: UserRound, 'event-types': Link2, availability: CalendarClock, bookings: CalendarCheck, emails: Mail, 'other-ways': MousePointerClick, payments: CreditCard, teams: UsersRound, account: ChartColumn }

/** A section of the documentation, by its id. */
export function SectionIcon({ id }: { id: string }) {
  const Icon = icons[id]
  return <span aria-hidden="true" className="bg-accent text-primary grid size-8 shrink-0 place-items-center rounded-lg"><Icon className="size-4" /></span>
}
