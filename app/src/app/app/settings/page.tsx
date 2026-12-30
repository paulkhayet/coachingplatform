import type { Metadata } from 'next'
import { Avatar } from '@/components/ui/avatar'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { saveProfilePhoto } from './actions'
import { saveBusinessProfile } from './business/actions'
import { BusinessProfileForm } from './business/form'
import { ProfileNameForm, ProfilePhotoForm } from './profile-forms'

export const metadata: Metadata = { title: 'Profile settings' }

export default async function ProfileSettingsPage() {
  const { user, business } = await requireWorkspace()
  const photo = await profilePhotoUrl(user.avatarPath)
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>{business.kind === 'personal' ? 'Guests see your name and photo on your booking page and in their emails.' : 'Your name is shown to your team and on the bookings you host. Where guests can choose who they meet, they see your photo too.'}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6">
          <ProfilePhotoForm save={saveProfilePhoto.bind(null, user.avatarPath)} hasPhoto={Boolean(user.avatarPath)}
            preview={<Avatar name={user.fullName} src={photo} className="size-16 text-lg" />} />
          <div className="grid grid-cols-1 gap-5 sm:max-w-md">
            <ProfileNameForm name={user.fullName} />
            <div className="grid gap-1 text-sm">
              <p className="font-medium">Sign-in email</p>
              <p className="text-muted-foreground break-all">{user.email}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      {business.kind === 'personal' && <AboutYou businessId={business.id} />}
    </div>
  )
}

/** The rest of what guests read about someone (D-071). A business has its own, in its settings. */
async function AboutYou({ businessId }: { businessId: string }) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').select('about, website_url, contact_email').eq('id', businessId)
    .maybeSingle<{ about: string | null; website_url: string | null; contact_email: string | null }>()
  return (
    <Card>
      <CardHeader>
        <CardTitle>About you</CardTitle>
        <CardDescription>All optional, and shown at the top of your booking page.</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? <p className="text-sm">Couldn’t load these details. Refresh the page to try again.</p> : (
          <BusinessProfileForm save={saveBusinessProfile.bind(null, businessId)} aboutHint="A line or two about you, or what people can book."
            initial={{ about: data?.about ?? null, websiteUrl: data?.website_url ?? null, contactEmail: data?.contact_email ?? null }} />
        )}
      </CardContent>
    </Card>
  )
}
