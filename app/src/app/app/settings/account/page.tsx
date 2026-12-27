import type { Metadata } from 'next'
import Link from 'next/link'
import { ActionRow } from '@/components/ui/action-row'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ACCOUNT_PATH } from '@/lib/settings-paths'
import { requireWorkspace } from '@/lib/workspace'
import { deletion } from './deletion'

export const metadata: Metadata = { title: 'Account' }

// Deleting tells each guest with a booking still to come, one after another.
export const maxDuration = 300

/** Password, bookings download, and deleting the account (D-084). */
export default async function AccountPage() {
  const { user, business } = await requireWorkspace()
  const { description, body } = await deletion(user, ACCOUNT_PATH)
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Card className="py-0">
        <div className="divide-y">
          <ActionRow title="Password" action={<Button asChild variant="outline" size="sm"><Link href="/reset-password">Choose a new password</Link></Button>}>
            You sign in as {user.email}. If you use Google to sign in, you don’t need a password here.
          </ActionRow>
          <ActionRow title="Download your bookings" action={<Button asChild variant="outline" size="sm"><a href="/app/bookings/export" download>Download CSV</a></Button>}>
            Every past, upcoming and cancelled booking for {business.name}, for any spreadsheet.
          </ActionRow>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete your account</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    </div>
  )
}
