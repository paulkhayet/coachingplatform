import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { requireWorkspace } from '@/lib/workspace'
import { canBeLinked, clientLinkTypes } from '../access'
import { ClientLinkForm } from './form'

export const metadata: Metadata = { title: 'New client link' }

export default async function NewClientLinkPage() {
  const { business, membership } = await requireWorkspace()
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.clientLinks) redirect('/app/booking-pages/client-links')
  const types = (await clientLinkTypes(business.id, membership)).filter(canBeLinked)
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New client link" back={{ href: '/app/booking-pages/client-links', label: 'Client links' }}>They can book any time you’re free in the next 60 days, until they’ve used every session.</PageHeader>
      <Card>
        {types.length === 0 ? (
          <>
            <CardHeader>
              <CardTitle className="text-base">There’s nothing to book yet</CardTitle>
              <CardDescription>You need an event type that’s on, that you host, and that takes one guest at a time.</CardDescription>
            </CardHeader>
            <CardContent><Button asChild variant="outline"><Link href="/app/booking-pages">Event types</Link></Button></CardContent>
          </>
        ) : <CardContent><ClientLinkForm types={types.map(({ id, title, lengths }) => ({ id, title, lengths }))} /></CardContent>}
      </Card>
    </div>
  )
}
