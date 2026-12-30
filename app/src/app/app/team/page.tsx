import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { workspacePlan } from '@/lib/billing/server'
import { TEAM } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { PLAN_PATH } from '@/lib/settings-paths'
import { ChevronRight, CircleAlert, Mail, Plus } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Avatar } from '@/components/ui/avatar'
import { Fold, Folds } from '@/components/ui/fold'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { canAssignHosts, canManageTeam, roleLabel } from '@/lib/roles'
import { Button } from '@/components/ui/button'
import { groupsOf, type Group } from './groups/data'
import type { MemberRole } from '@/db/schema'
import { freeTimes, upcomingByMember } from '@/lib/booking/server'
import { timeRange } from '@/lib/booking/when'
import { zonedParts, zonedTime } from '@/lib/slots'
import { TO_DO, setupLeft, type ToDo } from '@/lib/team/setup'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ChangeRole, InvitationActions, InviteForm, LeaveBusiness, MembersShare, RemoveMemberButton } from './forms'
import { coachOptions } from '../booking-pages/hosts'

export const metadata: Metadata = { title: 'Team' }
// Removing someone moves or cancels their bookings one after another, telling each guest.
export const maxDuration = 300

type Row = { id: string; user_id: string; role: MemberRole; status: string; title: string | null; coaches: boolean }

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ handed?: string }> }) {
  const { business, user, membership } = await requireWorkspace()
  if (business.kind === 'personal') notFound()
  const [plan, { handed }] = await Promise.all([workspacePlan(business.id), searchParams])
  const isOwner = canManageTeam(membership.role)
  const supabase = await createClient()
  // Row-level security limits both queries to this business and its members.
  const [groups, { data: setting }, { data: everyone }] = await Promise.all([groupsOf(business.id), supabase.from('businesses').select('members_share').eq('id', business.id).maybeSingle<{ members_share: boolean }>(), supabase.from('memberships').select('id, user_id, role, status, title, coaches').eq('business_id', business.id).order('created_at').returns<Row[]>()])
  const ids = (everyone ?? []).map((m) => m.user_id)
  const { data: profiles } = ids.length ? await supabase.from('profiles').select('id, full_name, email').in('id', ids) : { data: [] }
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p as { full_name: string | null; email: string | null }]))
  // Someone who left and then deleted their account has nothing to show or do here (D-135).
  const members = (everyone ?? []).filter((m) => m.status === 'active' || byId.get(m.user_id)?.email)
  // Owners only (row-level security returns nothing for anyone else).
  const { data: invites } = isOwner
    ? await supabase.from('invitations').select('id, email, role, created_at, expires_at').eq('business_id', business.id).is('accepted_at', null).order('created_at', { ascending: false }).returns<{ id: string; email: string; role: MemberRole; created_at: string; expires_at: string }[]>()
    : { data: [] }
  // For choosing what happens to someone's bookings when they're removed (D-094).
  const [upcoming, hosts] = isOwner ? await Promise.all([upcomingByMember(business.id), coachOptions(business.id)]) : [new Map<string, number>(), []]
  // Who can't be booked properly yet (D-153).
  const left = canAssignHosts(membership.role) ? await setupLeft(business.id) : new Map<string, ToDo[]>()
  const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: business.timezone })
  const active = members.filter((m) => m.status === 'active').length
  // An open invitation holds a seat, as checkCanInvite counts it.
  const held = (invites ?? []).filter((i) => new Date(i.expires_at) > new Date()).length

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Team" help="invite-people">
        Everyone with access to {business.name}.{isOwner ? ' Anyone you invite who already uses schedulefa.st keeps one account for everything.' : ''}
      </PageHeader>
      {handed && !isOwner && <Alert variant="success"><AlertDescription>{business.name} has a new owner, and you’re an administrator now.</AlertDescription></Alert>}
      <section className="grid grid-cols-1 gap-2" aria-labelledby="people">
        <h2 id="people" className="text-sm font-semibold">{members.length} {members.length === 1 ? 'member' : 'members'}{held > 0 && <span className="text-muted-foreground font-normal">, {held} invited</span>}{left.size > 0 && <span className="text-muted-foreground font-normal">, {left.size} not set up yet</span>}</h2>
        <ul className="bg-card divide-y rounded-xl border shadow-xs">
          {members.map((m) => {
            const p = byId.get(m.user_id)
            const name = p?.full_name ?? p?.email ?? 'Unknown'
            const runs = m.role === 'coach' ? groups.filter((g) => g.leads.includes(m.id)) : []
            return (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 flex-1 basis-40 items-center gap-3">
                  <Avatar name={name} className="size-9" />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium break-words">{name}{m.user_id === user.id && <span className="text-muted-foreground font-normal"> (you)</span>}</p>
                    <p className="text-muted-foreground truncate">{p?.email}</p>
                    <Dots>{[m.role === 'coach' && runs.length ? `Group administrator for ${names.format(runs.map((g) => g.name))}` : roleLabel[m.role], m.title?.toLowerCase() !== roleLabel[m.role].toLowerCase() && m.title, m.role !== 'coach' && m.coaches && 'Takes calls too', ...groups.filter((g) => g.people.includes(m.id) && !runs.includes(g)).map((g) => g.name)]}</Dots>
                    {left.has(m.id) && <p className="mt-1 flex items-start gap-1.5"><CircleAlert aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" /> <span>Still to do: {left.get(m.id)!.map((t) => TO_DO[t]).join(' and ')}</span></p>}
                  </div>
                </div>
                {m.status !== 'active' && <Badge variant="outline" className="capitalize">{m.status}</Badge>}
                {isOwner && m.role !== 'owner' && m.status === 'active' && <ChangeRole membershipId={m.id} name={name} businessName={business.name} role={m.role} />}
                {isOwner && m.role !== 'owner' && m.user_id !== user.id && <RemoveMemberButton membershipId={m.id} name={name} businessName={business.name} active={m.status === 'active'} upcoming={upcoming.get(m.id) ?? 0} others={hosts.filter((h) => h.id !== m.id)} />}
              </li>
            )
          })}
          {(invites ?? []).map((inv) => {
            const expired = new Date(inv.expires_at) <= new Date()
            return (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                  <span aria-hidden="true" className="text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full border border-dashed"><Mail className="size-4" /></span>
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{inv.email}</p>
                    <Dots>{[roleLabel[inv.role], expired ? <span key="x" className="text-destructive">Expired {dateFmt.format(new Date(inv.expires_at))}</span> : `Invited ${dateFmt.format(new Date(inv.created_at))}, expires ${dateFmt.format(new Date(inv.expires_at))}`]}</Dots>
                  </div>
                </div>
                <InvitationActions invitationId={inv.id} email={inv.email} />
              </li>
            )
          })}
        </ul>
      </section>
      {(groups.length > 0 || (canAssignHosts(membership.role) && plan.plan === 'team')) && <Groups groups={groups} canAdd={canAssignHosts(membership.role) && plan.plan === 'team'} />}
      {isOwner && plan.plan === 'team' && <section className="bg-card rounded-xl border px-4 py-3.5 shadow-xs sm:px-5" aria-label="Shared event types"><MembersShare on={setting?.members_share ?? true} /></section>}
      {isOwner && (plan.plan === 'team' ? (
        <Card>
          <CardHeader>
            <CardTitle>Invite someone</CardTitle>
            <CardDescription>
              They get an email with a link to join. Their hours, calendar and other businesses stay theirs; you’ll see when they’re free for you.
            </CardDescription>
          </CardHeader>
          <CardContent><InviteForm /></CardContent>
          <CardFooter className="text-muted-foreground border-t pt-4 text-sm">
            <p>You’re using {active} of your {plan.seats} {plan.seats === 1 ? 'seat' : 'seats'}{held ? `, and ${held === 1 ? 'an invitation is' : `${held} invitations are`} holding ${held === 1 ? 'one' : held} more` : ''}. Guests never use one. If someone leaves, their seat is free for the next person. <Link href={PLAN_PATH} className="text-primary font-medium whitespace-nowrap hover:underline">Add seats</Link></p>
          </CardFooter>
        </Card>
      ) : (
        <UpgradeNotice title="Adding people comes with Team" owner>{formatCents(TEAM.first.cents)} for the first person and {formatCents(TEAM.extra.cents)} for each one after. You pay once, and your team keeps its seats.</UpgradeNotice>
      ))}
      {isOwner && <TeamFreeTimes coaches={members.filter((m) => m.coaches && m.status === 'active').map((m) => ({ id: m.id, name: byId.get(m.user_id)?.full_name ?? byId.get(m.user_id)?.email ?? 'Unknown' }))} businessName={business.name} timezone={business.timezone} />}
      {membership.role !== 'owner' && (
        <Card>
          <CardHeader>
            <CardTitle>Leave {business.name}</CardTitle>
            <CardDescription>You’ll lose access to {business.name}. Your account and your other businesses stay as they are.</CardDescription>
          </CardHeader>
          <CardContent><LeaveBusiness businessName={business.name} /></CardContent>
        </Card>
      )}
    </div>
  )
}

/** People sorted into groups, each with a booking page of its own (D-152). */
function Groups({ groups, canAdd }: { groups: Group[]; canAdd: boolean }) {
  return (
    <section className="grid grid-cols-1 gap-2" aria-labelledby="groups">
      <div className="flex items-end justify-between gap-x-4">
        <div className="grid min-w-0 gap-0.5">
          <h2 id="groups" className="text-sm font-semibold">Groups</h2>
          <p className="text-muted-foreground text-sm text-pretty">Sort people by what they do or where they are, like Sales. Each group has its own booking page.</p>
        </div>
        {canAdd && <Button asChild variant="outline" size="sm"><Link href="/app/team/groups/new"><Plus /> New group</Link></Button>}
      </div>
      {groups.length > 0 && (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
          {groups.map((g) => (
            <li key={g.id}>
              <Link href={`/app/team/groups/${g.id}`} className="focus-ring-inset hover:bg-muted/60 flex items-center gap-4 px-4 py-3.5 text-sm transition-colors sm:px-5">
                <span className="min-w-0 flex-1"><span className="block font-medium break-words">{g.name}</span><span className="text-muted-foreground">{g.people.length ? `${g.people.length} ${g.people.length === 1 ? 'person' : 'people'}` : 'Nobody yet'}</span></span>
                <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const names = new Intl.ListFormat('en-US')
const DAYS = 7

/** D-058: owners see when each coach is free for this business this week, without any details. */
async function TeamFreeTimes({ coaches, businessName, timezone }: { coaches: { id: string; name: string }[]; businessName: string; timezone: string }) {
  if (coaches.length === 0) return null
  const now = new Date()
  const today = zonedParts(now, timezone)
  const until = zonedTime(today.year, today.month, today.day + DAYS, 0, timezone)
  const results = await Promise.all(coaches.map(async (c) => ({ ...c, free: await freeTimes(c.id, now, until, now).catch(() => 'unknown' as const) })))
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, dateStyle: 'short' })
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric' })
  const dayName = (d: Date) => (dayKey.format(d) === dayKey.format(now) ? 'Today' : dayFmt.format(d))
  return (
    <section className="grid grid-cols-1 gap-2" aria-labelledby="free-times">
      <div className="grid gap-0.5">
        <h2 id="free-times" className="text-sm font-semibold">Free times this week</h2>
        <p className="text-muted-foreground text-sm text-pretty">When each person can take {businessName} calls, in your business time zone. What makes someone busy stays private.</p>
      </div>
      <Folds>
        {results.map((c) => {
          const free = Array.isArray(c.free) ? c.free : []
          const byDay = new Map<string, typeof free>()
          for (const iv of free) byDay.set(dayName(iv.start), [...(byDay.get(dayName(iv.start)) ?? []), iv])
          if (!free.length) {
            return (
              <div key={c.id} className="grid gap-x-4 gap-y-0.5 px-5 py-3.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
                <p className="font-medium">{c.name}</p>
                <p className="text-muted-foreground">{c.free === null ? 'Can’t be shown right now' : c.free === 'unknown' ? 'Can’t be shown right now (their calendar couldn’t be read)' : 'No free time this week'}</p>
              </div>
            )
          }
          return (
            <Fold key={c.id} title={c.name} summary={`Next free ${dayName(free[0].start).replace('Today', 'today')}, ${timeRange(free[0].start, free[0].end, timezone)}`}>
              <dl className="grid grid-cols-1 gap-3 text-sm sm:gap-2">
                {[...byDay].map(([day, times]) => (
                  <div key={day} className="grid gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
                    <dt>{day}</dt>
                    <dd className="text-muted-foreground flex flex-wrap gap-x-4 tabular-nums">{times.map((iv) => <span key={iv.start.getTime()} className="whitespace-nowrap">{timeRange(iv.start, iv.end, timezone)}</span>)}</dd>
                  </div>
                ))}
              </dl>
            </Fold>
          )
        })}
      </Folds>
    </section>
  )
}
