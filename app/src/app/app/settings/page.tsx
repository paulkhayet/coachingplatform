import type { Metadata } from 'next'
import { Avatar } from '@/components/ui/avatar'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { requireWorkspace } from '@/lib/workspace'
import { saveProfilePhoto } from './actions'
import { ProfileNameForm, ProfilePhotoForm } from './profile-forms'

export const metadata: Metadata = { title: 'Profile settings' }

export default async function ProfileSettingsPage() {
  const { user, business } = await requireWorkspace()
  const photo = await profilePhotoUrl(user.avatarPath)
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>{business.kind === 'personal' ? 'Guests see your name and photo on your booking page, and your name in their emails.' : 'Your name is shown to your team and on the bookings you host.'}</CardDescription>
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
  )
}
