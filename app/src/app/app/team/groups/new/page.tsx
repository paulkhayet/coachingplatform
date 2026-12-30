import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { TEAM } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { createGroup } from '../actions'
import { groupChoices } from '../choices'
import { groupsOf } from '../data'
import { GroupForm } from '../form'

export const metadata: Metadata = { title: 'New group' }

export default async function NewGroupPage() {
  const { business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) notFound()
  const { plan } = await workspacePlan(business.id)
  const { people, types } = await groupChoices(business.id, await groupsOf(business.id))
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New group" back={{ href: '/app/team', label: 'Team' }}>Sort people by what they do or where they are. Each group gets a booking page of its own.</PageHeader>
      {plan === 'team'
        ? <GroupForm action={createGroup} defaults={{ name: '', slug: '', about: '', people: [], leads: [], types: [] }} businessSlug={business.slug} people={people} types={types} label="Create group" manages />
        : <UpgradeNotice title="Groups come with Team" owner={membership.role === 'owner'}>{formatCents(TEAM.first.cents)} for the first person and {formatCents(TEAM.extra.cents)} for each one after, once.</UpgradeNotice>}
    </div>
  )
}
