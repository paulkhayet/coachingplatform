import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { bookingPath } from '@/lib/booking/links'
import { siteUrl } from '@/lib/env'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { saveGroup } from '../actions'
import { groupChoices } from '../choices'
import { groupsOf } from '../data'
import { DeleteGroup, GroupForm } from '../form'

export const metadata: Metadata = { title: 'Group' }

export default async function GroupPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ made?: string; partly?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const [{ id }, { made, partly }] = await Promise.all([params, searchParams])
  const groups = await groupsOf(business.id)
  const group = groups.find((g) => g.id === id)
  if (!group) notFound()
  const { people, types } = await groupChoices(business.id, groups, id)
  const path = bookingPath(business.slug, group.slug)
  const its = types.filter((t) => t.group === id)
  const manages = canAssignHosts(membership.role)
  const canEdit = manages || group.leads.includes(membership.id)
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={group.name} back={{ href: '/app/team', label: 'Team' }} actions={
        <>
          <CopyButton text={`${siteUrl}${path}`} />
          <Button asChild variant="outline" size="sm"><a href={path} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>
        </>
      }>
        <span className="break-all">schedulefa.st{path}</span>
      </PageHeader>
      {made && <Alert variant="success"><AlertDescription>{group.name} has its own page now. {its.length ? 'Copy its link and share it.' : 'Put an event type in it, so guests have something to book.'}</AlertDescription></Alert>}
      {partly && <Alert variant="warning"><AlertDescription>The group was made, but we couldn’t put everyone in it. Check who’s ticked, then save.</AlertDescription></Alert>}
      {canEdit ? (
        <>
          <GroupForm key={`${group.slug} ${[...group.people, ...group.leads].join()} ${its.length}`} action={saveGroup.bind(null, id)} defaults={{ name: group.name, slug: group.slug, about: group.about ?? '', people: group.people, leads: group.leads, types: its.map((t) => t.id) }} businessSlug={business.slug} people={people} types={types} label="Save changes" manages={manages} />
          {!manages && <Card><CardContent className="grid gap-1 text-sm"><h2 className="font-semibold">Event types</h2><p className="text-muted-foreground">{its.map((t) => t.title).join(', ') || 'None yet'}. <Link href="/app/booking-pages" className="text-primary hover:underline">Change them, or add one</Link></p></CardContent></Card>}
          {manages && <DeleteGroup id={id} name={group.name} />}
        </>
      ) : (
        <Card>
          <CardContent className="grid gap-4 text-sm">
            <div className="grid gap-1"><h2 className="font-semibold">People</h2><p className="text-muted-foreground">{people.filter((p) => group.people.includes(p.id)).map((p) => p.name).join(', ') || 'Nobody yet'}</p></div>
            <div className="grid gap-1"><h2 className="font-semibold">Event types</h2><p className="text-muted-foreground">{its.map((t) => t.title).join(', ') || 'None yet'}</p></div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
