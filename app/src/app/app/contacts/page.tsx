import type { Metadata } from 'next'
import Form from 'next/form'
import Link from 'next/link'
import { ChevronRight, Contact as ContactIcon, Search } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { SearchIcon } from '@/components/ui/link-pending'
import { PageHeader } from '@/components/ui/page-header'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { contactsOf, CONTACTS_PAGE } from '@/lib/booking/contacts'
import { searchWords } from '@/lib/booking/search'
import { PLAN_PATH } from '@/lib/settings-paths'
import { requireWorkspace } from '@/lib/workspace'
import { dayText } from './days'

export const metadata: Metadata = { title: 'Contacts' }

/** Everyone who has booked (D-169). */
export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const [{ q, page }, { limits, personal }] = await Promise.all([searchParams, workspacePlan(business.id)])
  if (!limits.contacts) {
    const owner = membership.role === 'owner'
    const plan = personal ? PRO.name : TEAM.name
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHeader title="Contacts" help="contacts" />
        <Empty icon={ContactIcon} title={`Everyone who has booked ${personal ? 'you' : business.name}, in one place`} action={owner && <Button asChild><Link href={PLAN_PATH}>See {plan}</Link></Button>}>
          Contacts are part of {plan}. See what each person has booked, keep private notes about them, and book them again.{owner ? '' : ' Ask the business owner to upgrade.'}
        </Empty>
      </div>
    )
  }

  const words = searchWords(q)
  const typed = words.join(' ')
  const number = Math.min(10_000, Math.max(1, Math.trunc(Number(page)) || 1))
  const found = await contactsOf(business.id, words, number)
  const href = (n: number) => { const p = new URLSearchParams({ ...(typed && { q: typed }), ...(n > 1 && { page: String(n) }) }); return `/app/contacts${p.size ? `?${p}` : ''}` }
  const now = new Date()
  const day = (d: Date) => dayText(d, business.timezone, now)
  const pages = found ? Math.ceil(found.total / CONTACTS_PAGE) : 0

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Contacts" help="contacts">{personal ? 'Everyone who has booked you.' : `Everyone who has booked with ${business.name}.`}</PageHeader>
      {!found ? (
        <Alert variant="destructive"><AlertDescription>Couldn’t load your contacts. Refresh the page to try again.</AlertDescription></Alert>
      ) : (
        <>
          {(found.total > 0 || typed) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Form action="/app/contacts" role="search" className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-72">
                <Input key={typed} type="search" name="q" before={<SearchIcon className="size-4"><Search className="size-4" aria-hidden="true" /></SearchIcon>} defaultValue={typed} maxLength={100} enterKeyHint="search" placeholder="Name or email" aria-label="Search contacts by name or email" />
                {typed && <Button asChild variant="ghost"><Link href="/app/contacts">Clear</Link></Button>}
              </Form>
              {found.total > 0 && <p className="text-muted-foreground text-sm">{found.total.toLocaleString('en-US')} {found.total === 1 ? 'person' : 'people'}</p>}
            </div>
          )}
          {found.contacts.length === 0 ? (
            <Empty icon={typed ? Search : ContactIcon} title={number > 1 ? 'Nobody else' : typed ? 'Nobody found' : 'No contacts yet'} action={number > 1 && <Button asChild variant="outline" size="sm"><Link href={href(1)}>Back to the start</Link></Button>}>
              {number > 1 ? 'That’s everyone.' : typed ? `No one’s name or email has “${typed}” in it.` : 'When someone books, they show up here with everything they’ve booked.'}
            </Empty>
          ) : (
            <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
              {found.contacts.map((c) => (
                <li key={c.id} className="has-[a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-center gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset sm:px-5">
                  <Avatar name={c.name} className="size-9" />
                  <div className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @2xl:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words"><Link href={`/app/contacts/${c.id}`} className="outline-none after:absolute after:inset-0">{c.name}</Link></p>
                      <p className="text-muted-foreground truncate text-sm">{c.email}</p>
                    </div>
                    <Dots>{[c.booked === 0 ? 'Nothing booked' : `${c.booked} ${c.booked === 1 ? 'booking' : 'bookings'}`, c.nextAt ? `Next ${day(c.nextAt)}` : c.lastAt && `Last ${day(c.lastAt)}`]}</Dots>
                  </div>
                  <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && number <= pages && (
            <nav aria-label="Pages of contacts" className="flex items-center justify-between gap-3 text-sm">
              {number > 1 ? <Button asChild variant="outline" size="sm"><Link href={href(number - 1)}>Back</Link></Button> : <span />}
              <span className="text-muted-foreground">Page {number} of {pages}</span>
              {number < pages ? <Button asChild variant="outline" size="sm"><Link href={href(number + 1)}>More</Link></Button> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  )
}
