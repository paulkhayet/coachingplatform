import Link from 'next/link'
import { signOut } from '@/app/(auth)/actions'
import { SubmitButton } from '@/components/submit-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { checkDeletion } from '@/lib/account/server'
import { workspacePlan } from '@/lib/billing/server'
import { signedInRecently } from '@/lib/recent-sign-in'
import { ACCOUNT_PATH } from '@/lib/settings-paths'
import { CONTACT_EMAIL } from '@/lib/site'
import { createClient } from '@/lib/supabase/server'
import { DeleteAccountForm } from './delete-form'

const list = new Intl.ListFormat('en-US')

/**
 * What deleting someone's account would do, and the way to do it (D-084). For Settings and for the page that
 * works without a business (D-135), each with its own frame. `path` is where to come back to after signing in again.
 */
export async function deletion(user: { id: string; email: string }, path: string): Promise<{ description: React.ReactNode; body: React.ReactNode }> {
  const [{ owned, elsewhere, upcoming, blockers }, { data }] = await Promise.all([checkDeletion(user.id), (await createClient()).auth.getClaims()])
  const plans = await Promise.all(owned.map(async (b) => ({ ...b, plan: await workspacePlan(b.id) })))
  const teams = elsewhere.filter((b) => b.active).map((b) => b.name)
  const gone = [
    'Your profile, and the way you sign in.',
    ...plans.map((b) => `${b.name}${b.kind === 'business' ? ' (business)' : ''}: its booking links, event types, bookings and settings.`),
    ...(upcoming ? [`${upcoming === 1 ? 'Your 1 upcoming booking is' : `Your ${upcoming} upcoming bookings are`} cancelled, and the guests are told.`] : []),
    ...(owned.length || elsewhere.length ? ['Your Google Calendar and Zoom connections, if you have any. Past events stay on your calendar.'] : []),
    ...plans.flatMap(({ name, plan }) => (plan.plan === 'free' ? [] : [
      `${plan.personal ? 'Your Pro plan' : `${name}’s Team plan and its ${plan.seats === 1 ? 'seat' : `${plan.seats} seats`}`}. It can’t be moved to a new account.${plan.bought.length ? ` If you paid in the last 14 days and want your money back, email ${CONTACT_EMAIL} before you delete.` : ''}`,
    ])),
  ]
  if (blockers.length) {
    return {
      description: 'You can’t delete your account just yet.',
      body: <Alert variant="warning"><AlertDescription><ul className="grid gap-1.5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></AlertDescription></Alert>,
    }
  }
  return {
    description: <>This can’t be undone.{owned.length > 0 && <> {path === ACCOUNT_PATH ? 'Download your bookings' : <Link href={ACCOUNT_PATH} className="text-primary font-medium hover:underline">Download your bookings</Link>} first if you want to keep them.</>}</>,
    body: (
      <div className="grid grid-cols-1 gap-4 text-sm">
        <div>
          <p>This deletes:</p>
          <ul className="mt-1 grid list-disc gap-1 pl-5">{gone.map((line) => <li key={line} className="break-words">{line}</li>)}</ul>
        </div>
        {teams.length > 0 && (
          <p>
            You also leave {list.format(teams)}, which {teams.length === 1 ? 'keeps' : 'keep'} the bookings you’ve hosted, without your name.
            {upcoming > 0 && ' If someone else there should take your upcoming ones, ask the owner to remove you from the team first. They can hand them over.'}
          </p>
        )}
        {signedInRecently(data?.claims.amr) ? <DeleteAccountForm email={user.email} /> : (
          <form action={signOut} className="grid grid-cols-1 gap-3">
            <input type="hidden" name="next" value={path} />
            <p>To make sure it’s you, sign in again first. You’ll come straight back here.</p>
            <SubmitButton variant="outline" className="justify-self-start" pendingLabel="Signing out…">Sign in again</SubmitButton>
          </form>
        )}
      </div>
    ),
  }
}
