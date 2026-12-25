import type { Metadata } from 'next'
import Link from 'next/link'
import { SearchX } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { SiteCard, SitePage } from '@/components/site-frame'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Page not found' }

/** Any address that leads nowhere. Mostly guests with a booking link that has been changed or taken down. */
export default function NotFound() {
  return (
    <SitePage className="max-w-sm">
      <SiteCard className="text-sm">
        <StatusHeader icon={SearchX} title="We can’t find that page">The link may be mistyped, or the page may have been taken down. If someone sent it to you, ask them for a new one.</StatusHeader>
        <Button asChild className="justify-self-center"><Link href="/">Go to the home page</Link></Button>
      </SiteCard>
    </SitePage>
  )
}
