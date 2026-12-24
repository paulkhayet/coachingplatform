import type { Metadata } from 'next'
import Link from 'next/link'
import { signOut } from '@/app/(auth)/actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { checkDeletion } from '@/lib/account/server'
import { workspacePlan } from '@/lib/billing/server'
import { signedInRecently } from '@/lib/recent-sign-in'
import { ACCOUNT_PATH } from '@/lib/settings-paths'
import { CONTACT_EMAIL } from '@/lib/site'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { DeleteAccountForm } from './delete-form'

export const metadata: Metadata = { title: 'Account' }

// Deleting tells each guest with a booking still to come, one after another.
export const maxDuration = 300

/** Password, bookings download, and deleting the account (D-084). */
export default async function AccountPage() {
  const { user, business } = await requireWorkspace()
  const [{ owned, upcoming, blockers }, { data }] = await Promise.all([checkDeletion(user.id), (await createClient()).auth.getClaims()])
  const plans = await Promise.all(owned.map(async (b) => ({ ...b, plan: await workspacePlan(b.id) })))
  const gone = [
    ...plans.map((b) => `${b.name}${b.kind === 'business' ? ' (business)' : ''}: its booking links, event types, bookings and settings.`),
    ...(upcoming ? [`${upcoming === 1 ? 'Your 1 upcoming booking is' : `Your ${upcoming} upcoming bookings are`} cancelled, and the guests are told.`] : []),
    'Your Google Calendar and Zoom connections, if you have any. Past events stay on your calendar.',
    ...plans.flatMap((b) => (b.plan.source === 'stripe' && b.plan.plan !== 'free' ? [`${b.name}’s subscription ends straight away, without a refund for the time left.`] : [])),
    ...plans.flatMap((b) => (b.plan.license ? [`Your Pro plan. It can’t be moved to a new account. If you paid for it in the last 14 days and want your money back, email ${CONTACT_EMAIL} before you delete.`] : [])),
  ]
  return (
    <div className="grid max-w-3xl gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>You sign in as {user.email}. If you use Google to sign in, you don’t need a password here.</CardDescription>
        </CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/reset-password">Choose a new password</Link></Button></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Download your bookings</CardTitle>
          <CardDescription>Every past, upcoming and cancelled booking for {business.name}, as a CSV file you can open in any spreadsheet.</CardDescription>
        </CardHeader>
        <CardContent><Button asChild variant="outline"><a href="/app/bookings/export" download>Download CSV</a></Button></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete your account</CardTitle>
          <CardDescription>{blockers.length ? 'You can’t delete your account just yet.' : 'This can’t be undone. Download your bookings first if you want to keep them.'}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          {blockers.length ? (
            <Alert variant="warning"><AlertDescription><ul className="grid gap-1.5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></AlertDescription></Alert>
          ) : (
            <>
              <div>
                <p>This deletes:</p>
                <ul className="mt-1 grid list-disc gap-1 pl-5">{gone.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
              {signedInRecently(data?.claims.amr) ? <DeleteAccountForm email={user.email} /> : (
                <form action={signOut} className="grid gap-3">
                  <input type="hidden" name="next" value={ACCOUNT_PATH} />
                  <p>To make sure it’s you, sign in again first. You’ll come straight back here.</p>
                  <SubmitButton variant="outline" className="justify-self-start" pendingLabel="Signing out…">Sign in again</SubmitButton>
                </form>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
