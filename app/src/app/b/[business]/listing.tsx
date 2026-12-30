import Link from 'next/link'
import { CalendarX2, ChevronRight, Clock, Globe, Mail } from 'lucide-react'
import { CountVisit } from '@/components/booking/count-visit'
import { Measure } from '@/components/booking/measure'
import { GuestFrame } from '@/components/booking/guest-frame'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { LinkIcon, LinkLine } from '@/components/ui/link-pending'
import { businessLogoUrl } from '@/lib/business-logo'
import { personFrom, personKey } from '@/lib/booking/hosting'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { only, prefillFrom, prefillQuery } from '@/lib/booking/prefill'
import type { listPublicPages } from '@/lib/booking/server'
import { profilePhotoUrl } from '@/lib/profile-photo'

export type Listed = NonNullable<Awaited<ReturnType<typeof listPublicPages>>>

/** What there is to book with a business or a person, or with one group of a business (D-152). */
export async function BookingListing({ found, query }: { found: Listed; query: Record<string, string | string[] | undefined> }) {
  const { business, group } = found
  const { name, websiteUrl, contactEmail } = business
  const about = group ? group.about : business.about
  // Where guests can choose who they meet, they can start with the person (D-150).
  const person = personFrom(only(query.with), found.people)
  const pages = person ? found.pages.filter((p) => person.pages.includes(p.id) || p.hostMembershipId === person.id) : found.pages
  const details = prefillFrom(query)
  const home = bookingPath(business.slug)
  const here = bookingPath(business.slug, group?.slug)
  // The whole business's page: what isn't in a group, then each group's.
  const sections = group || person ? [{ group: null, pages }] : [{ group: null, pages: pages.filter((p) => !found.groups.some((g) => g.id === p.groupId)) }, ...found.groups.map((g) => ({ group: g, pages: pages.filter((p) => p.groupId === g.id) }))]
  return (
    <>
    <GuestFrame side={
      <>
        <div className="flex items-center gap-4 md:grid md:gap-5">
          {business.kind === 'personal'
            ? <Avatar name={name} src={await profilePhotoUrl(found.photoPath)} className="size-16 text-xl md:size-20 md:text-2xl" />
            : <BusinessMark name={name} logoUrl={businessLogoUrl(business.logoPath)} className="size-16 rounded-xl text-2xl md:size-20 md:text-3xl" />}
          <div className="grid min-w-0 gap-1">
            {group && <Link href={`${home}${prefillQuery(details)}`} className="text-muted-foreground hover:text-foreground justify-self-start text-sm break-words hover:underline">{name}<LinkLine /></Link>}
            <h1 className="min-w-0 text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{group?.name ?? name}</h1>
          </div>
        </div>
        {about && <p className="text-sm break-words whitespace-pre-line">{about}</p>}
        {(websiteUrl || contactEmail) && (
          <div className="text-muted-foreground grid grid-cols-1 justify-items-start gap-2 text-sm">
            {websiteUrl && (
              <a href={websiteUrl} target="_blank" rel="noreferrer" className="hover:text-foreground flex max-w-full items-center gap-2.5 hover:underline">
                <Globe aria-hidden="true" className="size-4 shrink-0" /> <span className="truncate">{websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
              </a>
            )}
            {contactEmail && (
              <a href={`mailto:${contactEmail}`} className="hover:text-foreground flex max-w-full items-center gap-2.5 hover:underline"><Mail aria-hidden="true" className="size-4 shrink-0" /> <span className="truncate">{contactEmail}</span></a>
            )}
          </div>
        )}
      </>
    }>
      <CountVisit business={business.slug} page={group?.slug ?? null} />
      {found.pages.length > 0 ? (
        <>
          {person ? (
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={person.name} src={await profilePhotoUrl(person.photoPath)} className="size-11 text-sm" />
              <div className="min-w-0">
                <h2 className="text-lg leading-snug font-semibold tracking-tight break-words">Book with {person.name}</h2>
                <Link href={`${here}${prefillQuery(details)}`} className="text-primary text-sm hover:underline">See everything<LinkLine /></Link>
              </div>
            </div>
          ) : <h2 className="mb-4 text-lg font-semibold tracking-tight">Choose what you’d like to book</h2>}
          {sections.filter((s) => s.pages.length > 0).map((s) => (
            <div key={s.group?.id ?? 'all'} className="not-first-of-type:mt-6">
              {s.group && <h3 className="mb-1 text-sm font-semibold"><Link href={`${bookingPath(business.slug, s.group.slug)}${prefillQuery(details)}`} className="focus-ring text-muted-foreground hover:text-foreground rounded-sm break-words hover:underline">{s.group.name}<LinkLine /></Link></h3>}
              <ul className="-mx-3">
                {s.pages.map((p) => (
                  <Row key={p.slug} href={`${bookingPath(business.slug, p.slug)}${prefillQuery(details, person && p.guestPicks ? personKey(person, found.people) : undefined)}`} title={p.title} text={p.description}>
                    {p.whose ? `With ${p.whose} · ` : ''}{lengthText(lengthOptions(p))}{p.places ? ` · Group event for up to ${p.places} guests` : ''}
                  </Row>
                ))}
              </ul>
            </div>
          ))}
          {!person && found.people.length > 1 && (
            <section aria-labelledby="people" className="mt-4 border-t pt-6">
              <h2 id="people" className="mb-3 text-lg font-semibold tracking-tight">Or choose who you’d like to meet</h2>
              <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {await Promise.all(found.people.map(async (p) => (
                  <li key={p.id} className="min-w-0">
                    <Link href={`${here}${prefillQuery(details, personKey(p, found.people))}`} className="focus-ring hover:bg-muted border-input relative flex h-full min-h-12 items-center gap-2.5 rounded-md border py-1.5 pr-3.5 pl-2 text-sm font-medium transition-colors">
                      <Avatar name={p.name} src={await profilePhotoUrl(p.photoPath)} />
                      <span className="min-w-0 leading-snug break-words">{p.name}</span>
                      <LinkLine />
                    </Link>
                  </li>
                )))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <div className="text-muted-foreground grid h-full min-h-40 content-center justify-items-center gap-3 text-center text-sm">
          <CalendarX2 aria-hidden="true" className="size-6 opacity-70" />
          <p className="max-w-xs text-balance">There’s nothing to book here right now.{contactEmail ? ` You can email ${name} instead.` : ' Please check back later.'}</p>
        </div>
      )}
    </GuestFrame>
    <Measure business={business} path={here} title={group ? `${group.name}, ${name}` : name} />
    </>
  )
}

function Row({ href, title, text, children }: { href: string; title: string; text?: string | null; children?: React.ReactNode }) {
  return (
    <li className="group/row relative not-first:before:absolute not-first:before:inset-x-3 not-first:before:top-0 not-first:before:border-t not-first:before:border-border">
      <Link href={href} className="group hover:bg-muted/70 my-1 flex items-center gap-4 rounded-lg px-3 py-4 transition-colors focus-ring">
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="font-semibold break-words">{title}</span>
          {children && <span className="text-muted-foreground flex items-start gap-2 text-sm"><Clock aria-hidden="true" className="mt-0.75 size-3.5 shrink-0" /> <span>{children}</span></span>}
          {text && <span className="text-muted-foreground mt-0.5 line-clamp-2 text-sm">{text}</span>}
        </span>
        <LinkIcon className="text-muted-foreground size-5 shrink-0"><ChevronRight aria-hidden="true" className="text-muted-foreground group-hover:text-foreground size-5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" /></LinkIcon>
      </Link>
    </li>
  )
}
