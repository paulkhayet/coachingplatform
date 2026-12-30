import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { bookingPath } from '@/lib/booking/links'
import { isPart } from '@/lib/booking/template-parts'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { defaultsFrom, type PageRow } from '../../defaults'
import { coachOptions } from '../../hosts'
import { byColumn } from '../../save'
import { DeleteTemplate } from '../choices'
import { templateOf } from '../data'
import { TemplateEditor } from '../editor'

export const metadata: Metadata = { title: 'Template' }

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ made?: string; saved?: string }> }) {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  const [{ id }, { made, saved }] = await Promise.all([params, searchParams])
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const template = /^[0-9a-f-]{36}$/.test(id) ? await templateOf(business.id, id) : null
  if (!template) notFound()
  const nameOf = new Map((await coachOptions(business.id)).map((p) => [p.id, p.name]))
  const n = template.copies.length
  const have = n === 0 ? 'Nobody has it yet' : `${n} ${n === 1 ? 'person has' : 'people have'} it`
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={template.title} back={{ href: '/app/booking-pages/templates', label: 'Templates' }}>Changes to what stays the same reach everyone’s copy as soon as you save.</PageHeader>
      {made && <Alert variant="success"><AlertDescription>{n ? `${n === 1 ? 'One person has' : `${n} people have`} it now, and guests can book ${n === 1 ? 'it' : 'each of them'}.` : 'It’s saved. Choose who gets it when you’re ready.'}</AlertDescription></Alert>}
      <TemplateEditor key={template.updated_at} workspace={workspace} id={id} defaults={defaultsFrom({ ...byColumn(template.settings), slug: template.slug } as PageRow)} chosen={template.targets.flatMap((t) => t.membership_id ?? t.group_id ?? [])} everyone={template.everyone} locked={template.locked.filter(isPart)} bottom={have} saved={Boolean(saved)} />
      {n > 0 && (
        <Card>
          <CardHeader><CardTitle>Who has it</CardTitle></CardHeader>
          <CardContent>
            <ul className="-my-2 divide-y text-sm">
              {template.copies.map((c) => (
                <li key={c.id} className="grid gap-0.5 py-2.5">
                  <Link href={`/app/booking-pages/${c.id}`} className="font-medium break-words hover:underline">{nameOf.get(c.host_membership_id) ?? 'Former member'}</Link>
                  <span className="text-muted-foreground break-all">{c.active ? `schedulefa.st${bookingPath(business.slug, c.slug)}` : 'Turned off'}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <DeleteTemplate id={id} copies={n} />
    </div>
  )
}
