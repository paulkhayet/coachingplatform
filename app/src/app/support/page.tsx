import type { Metadata } from 'next'
import Link from 'next/link'
import { ContactForm } from '@/app/contact/form'
import { SiteCard, SitePage } from '@/components/site-frame'
import { CONTACT_EMAIL, SUPPORT } from '@/lib/site'
import { DELETE_ACCOUNT_PATH, HELP_PATH, WEBHOOKS_HELP_PATH, ZOOM_HELP_PATH } from '@/lib/settings-paths'

export const metadata: Metadata = { title: 'Support', description: 'Get help with schedulefa.st.' }

const link = 'text-primary font-medium hover:underline'

/** Where people get help, and when to expect an answer (D-140). Zoom's App Marketplace links to it. */
export default function SupportPage() {
  return (
    <SitePage className="max-w-lg">
      <SiteCard title="Support" description={`Tell us what you were doing and what happened. We answer by email ${SUPPORT.reply}.`}>
        <dl className="bg-muted/50 grid gap-3 rounded-xl p-4 text-sm sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-x-4">
          <dt className="font-medium max-sm:-mb-2.5">Hours</dt>
          <dd className="text-muted-foreground">{SUPPORT.hours}</dd>
          <dt className="font-medium max-sm:-mb-2.5">Email</dt>
          <dd className="min-w-0"><a href={`mailto:${CONTACT_EMAIL}`} className={`${link} break-all`}>{CONTACT_EMAIL}</a></dd>
          <dt className="font-medium max-sm:-mb-2.5">Guides</dt>
          <dd className="grid justify-items-start gap-1.5">
            <Link href={HELP_PATH} className={link}>Documentation: every guide, with search</Link>
            <Link href={`${HELP_PATH}/no-times-showing`} className={link}>Why can’t guests see any times?</Link>
            <Link href={`${HELP_PATH}/spam`} className={link}>Emails that land in spam</Link>
            <Link href={ZOOM_HELP_PATH} className={link}>Using Zoom with schedulefa.st</Link>
            <Link href={WEBHOOKS_HELP_PATH} className={link}>Webhooks</Link>
            <Link href={DELETE_ACCOUNT_PATH} className={link}>Delete your account</Link>
          </dd>
        </dl>
        <p className="text-muted-foreground text-sm">Need to move or cancel a booking? Use the link in your confirmation email, or reply to it to reach your host.</p>
        <ContactForm plan="other" />
      </SiteCard>
    </SitePage>
  )
}
