import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SiteCard, SitePage } from '@/components/site-frame'
import { DELETE_ACCOUNT_PATH } from '@/lib/settings-paths'
import { getUser } from '@/lib/workspace'
import { deletion } from '../../app/settings/account/deletion'

export const metadata: Metadata = { title: 'Delete your account', robots: { index: false } }

// Deleting tells each guest with a booking still to come, one after another.
export const maxDuration = 300

/**
 * Deleting an account, for anyone who can sign in (D-135). Settings needs a business, which people who never
 * finished setting up, or who left the only team they were on, don't have. It's also one address to send people to.
 */
export default async function DeleteAccountPage() {
  const user = await getUser()
  if (!user) redirect(`/sign-in?next=${DELETE_ACCOUNT_PATH}`)
  const { description, body } = await deletion({ id: user.id, email: user.email ?? '' }, DELETE_ACCOUNT_PATH)
  return (
    <SitePage className="max-w-lg">
      <SiteCard title="Delete your account" description={<>You’re signed in as {user.email}. {description}</>}>{body}</SiteCard>
      <p className="text-muted-foreground text-center text-sm">Changed your mind? <Link href="/app" className="text-primary font-medium hover:underline">Keep my account</Link></p>
    </SitePage>
  )
}
