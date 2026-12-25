import type { Metadata } from 'next'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createClient } from '@/lib/supabase/server'
import { PLAN_PATH } from '@/lib/settings-paths'
import { requireWorkspace } from '@/lib/workspace'
import { canManageTeam } from '@/lib/roles'
import { describeHours, parseWeeklyHours } from '@/lib/slots'
import { timeZoneLabel } from '@/lib/time-zones'
import { bookingPath } from '@/lib/booking/links'
import { BusinessMark } from '@/components/business-mark'
import { businessLogoUrl } from '@/lib/business-logo'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { saveBookingLink, saveBrandColor, saveBusinessLogo, saveBusinessName, saveBusinessProfile, saveReservationSettings } from './actions'
import { BrandColorForm } from './color-form'
import { BookingLinkForm, BusinessLogoForm, BusinessNameForm, BusinessProfileForm, OpeningHoursForm, ReservationSettingsForm } from './form'

export const metadata: Metadata = { title: 'Business settings' }

export default async function BusinessSettingsPage() {
  const { business, membership } = await requireWorkspace()
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses')
    .select('opening_hours, payment_reminder_hours, unpaid_cancellation_hours, logo_path, about, website_url, contact_email, brand_color').eq('id', business.id)
    .maybeSingle<{ opening_hours: unknown; payment_reminder_hours: number | null; unpaid_cancellation_hours: number | null
      logo_path: string | null; about: string | null; website_url: string | null; contact_email: string | null; brand_color: string | null }>()
  const logoUrl = businessLogoUrl(data?.logo_path)
  const hours = data?.opening_hours ? parseWeeklyHours(data.opening_hours) : null
  const zone = timeZoneLabel(business.timezone)
  const owner = canManageTeam(membership.role)
  const link = <BookingLinkForm key={business.id} slug={business.slug} save={saveBookingLink.bind(null, business.id)} />
  const profileForm = (
    <BusinessProfileForm save={saveBusinessProfile.bind(null, business.id)} aboutHint={business.kind === 'personal' ? 'A line or two about you, or what people can book.' : undefined}
      initial={{ about: data?.about ?? null, websiteUrl: data?.website_url ?? null, contactEmail: data?.contact_email ?? null }} />
  )
  const { limits } = await workspacePlan(business.id)
  const colorCard = owner && (
    <Card>
      <CardHeader>
        <CardTitle>Your color</CardTitle>
        <CardDescription>For the buttons and links on your booking pages, in the calendar on your website and in emails to guests.</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? <p className="text-sm">Couldn’t load your color. Refresh the page to try again.</p>
          : limits.brandColor ? <BrandColorForm initial={data?.brand_color ?? null} save={saveBrandColor.bind(null, business.id)} />
            : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
                <p className="font-medium">Your own color comes with {business.kind === 'personal' ? PRO.name : TEAM.name}.</p>
                <Button asChild variant="outline" size="sm"><Link href={PLAN_PATH}>{business.kind === 'personal' ? 'See Pro' : 'See Team'}</Link></Button>
              </div>
            )}
      </CardContent>
    </Card>
  )
  if (business.kind === 'personal') {
    // D-077: a personal account has no business settings, just the page guests see.
    return (
      <div className="grid max-w-3xl grid-cols-1 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Your link</CardTitle>
            <CardDescription>Where people go to book time with you.</CardDescription>
          </CardHeader>
          <CardContent className="w-full sm:max-w-lg">{link}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>About you</CardTitle>
            <CardDescription>All optional, and shown at the top of your booking page. Your name and photo come from <Link href="/app/settings" className="text-primary hover:underline">Profile</Link>.</CardDescription>
          </CardHeader>
          <CardContent>{error ? <p className="text-sm">Couldn’t load these details. Refresh the page to try again.</p> : profileForm}</CardContent>
        </Card>
        {colorCard}
      </div>
    )
  }
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Card>
        <CardHeader>
          <CardTitle>{owner ? 'Business' : business.name}</CardTitle>
          <CardDescription>{zone}. {owner ? <>People are on the <Link href="/app/team" className="text-primary hover:underline">Team page</Link>.</> : 'Only the owner can change this.'}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6">
          {error ? <p className="text-sm">Couldn’t load the business profile. Refresh the page to try again.</p> : owner ? <>
            <BusinessLogoForm name={business.name} logoUrl={logoUrl} save={saveBusinessLogo.bind(null, business.id, data?.logo_path ?? null)} />
            <div className="grid grid-cols-1 gap-5 sm:max-w-lg">
              <BusinessNameForm name={business.name} save={saveBusinessName.bind(null, business.id)} />
              {link}
            </div>
          </> : (
            <div className="flex items-start gap-4">
              <BusinessMark name={business.name} logoUrl={logoUrl} className="size-16 rounded-lg text-2xl" />
              <div className="grid min-w-0 gap-1 text-sm break-words">
                <p className="whitespace-pre-line">{data?.about || 'No description yet.'}</p>
                {data?.website_url && <a href={data.website_url} className="text-primary hover:underline" target="_blank" rel="noreferrer">{data.website_url}</a>}
                {data?.contact_email && <p>{data.contact_email}</p>}
                <p><Link href="/app/team" className="text-primary hover:underline">See who’s on the team</Link></p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      {owner && !error && (
        <Card>
          <CardHeader>
            <CardTitle>About {business.name}</CardTitle>
            <CardDescription>All optional, and shown on your booking pages at schedulefa.st{bookingPath(business.slug)}.</CardDescription>
          </CardHeader>
          <CardContent>{profileForm}</CardContent>
        </Card>
      )}
      {colorCard}
      <Card>
        <CardHeader>
          <CardTitle>Opening hours</CardTitle>
          <CardDescription>In {business.name}’s time zone ({zone}). A time is bookable when both the business and the host are open.</CardDescription>
        </CardHeader>
        <CardContent>
          {owner ? (
            <OpeningHoursForm initial={hours} businessName={business.name} />
          ) : (
            <p className="text-sm">{hours ? `${business.name} is open ${describeHours(hours)}.` : `${business.name} hasn’t limited its opening hours.`} Only the owner can change this.</p>
          )}
        </CardContent>
      </Card>
      {business.coaching_enabled && <Card>
        <CardHeader>
          <CardTitle>Coaching reservations</CardTitle>
          <CardDescription>Hold times against a client’s package allowance. Meeting details go out once the session is covered by payment.</CardDescription>
        </CardHeader>
        <CardContent>
          {error ? <p className="text-sm">Couldn’t load the reservation settings. Refresh the page to try again.</p>
            : owner ? <ReservationSettingsForm save={saveReservationSettings.bind(null, business.id)}
              initial={{ enabled: business.allow_advance_reservations, reminder: data?.payment_reminder_hours ?? null, cutoff: data?.unpaid_cancellation_hours ?? null }} />
              : <p className="text-sm">Advance reservations are {business.allow_advance_reservations ? 'enabled' : 'disabled'}. Only the owner can change this.</p>}
        </CardContent>
      </Card>}
    </div>
  )
}
