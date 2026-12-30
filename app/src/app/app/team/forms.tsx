'use client'

import { useActionState, useState } from 'react'
import { Choice } from '@/components/ui/choice'
import { NativeSelect } from '@/components/ui/native-select'
import { Alert, AlertDescription, FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, TextField } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { SaveRow } from '@/components/ui/save-row'
import { cancelInvitation, changeRole, inviteMember, leaveBusiness, removeMember, resendInvitation, setMembersShare, type InviteState, type TeamState } from './actions'

/** Remove a member, with a confirm step to choose what happens to their upcoming bookings (D-094). */
export function RemoveMemberButton({ membershipId, name, businessName, active, upcoming, others }: { membershipId: string; name: string; businessName: string; active: boolean; upcoming: number; others: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(removeMember, {})
  const [confirming, setConfirming] = useState(false)
  // Still here once they're inactive, to say what happened.
  if (state.ok) return <span role="status" className="text-muted-foreground max-w-xs text-right text-xs whitespace-normal">{state.message}</span>
  if (!active) return null
  if (!confirming) return <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>Remove</Button>
  return (
    <form action={action} className="bg-muted/50 grid w-full gap-3 rounded-lg p-4">
      <input type="hidden" name="membershipId" value={membershipId} />
      <p className="text-sm">Remove {name} from {businessName}? Event types only they host are turned off, and bookings they host with others go ahead without them.</p>
      {upcoming > 0 && others.length > 0 ? (
        <>
          <Label htmlFor={`hand-to-${membershipId}`} >Their {upcoming === 1 ? 'upcoming booking' : `${upcoming} upcoming bookings`}</Label>
          <NativeSelect id={`hand-to-${membershipId}`} name="handTo" defaultValue="anyone">
            {others.length > 1 && <option value="anyone">Give to whoever’s free</option>}
            {others.map((o) => <option key={o.id} value={o.id}>Give to {o.name}</option>)}
            <option value="cancel">Cancel</option>
          </NativeSelect>
          <p className="text-muted-foreground text-xs">We’ll tell the guests. A booking is cancelled if nobody you choose is free then, and paid guests are refunded.</p>
        </>
      ) : upcoming > 0 && <p className="text-muted-foreground text-xs">Their {upcoming === 1 ? 'upcoming booking is' : `${upcoming} upcoming bookings are`} cancelled, and paid guests refunded.</p>}
      {state.message && <p className="text-destructive text-xs">{state.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>{pending ? 'Removing…' : 'Remove'}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Keep</Button>
      </div>
    </form>
  )
}

const ROLES = {
  coach: 'Member: takes calls and sets up their own event types',
  admin: 'Administrator: runs event types, bookings and groups',
  owner: 'Owner: runs everything, instead of you',
}

/** What someone can do here, or handing the business over to them (D-154). */
export function ChangeRole({ membershipId, name, businessName, role }: { membershipId: string; name: string; businessName: string; role: 'coach' | 'admin' }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(changeRole, {})
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<keyof typeof ROLES>(role)
  const [seen, setSeen] = useState(state)
  if (seen !== state) {
    setSeen(state)
    if (state.ok) setOpen(false)
  }
  if (!open) return <Button type="button" variant="ghost" size="sm" onClick={() => { setPicked(role); setOpen(true) }} aria-label={`Change ${name}’s role`}>Change role</Button>
  return (
    <form action={action} className="bg-muted/50 grid w-full gap-3 rounded-lg p-4">
      <input type="hidden" name="membershipId" value={membershipId} />
      <Field id={`role-${membershipId}`} label={`${name}’s role`}>
        <NativeSelect id={`role-${membershipId}`} name="role" value={picked} onChange={(e) => setPicked(e.target.value as keyof typeof ROLES)}>
          {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </Field>
      {picked === 'owner'
        ? <p className="text-sm">Hand {businessName} over to {name}? They’ll look after its plan, settings and team, and you become an administrator. Only {name} can change that back. Bookings and event types stay as they are, and payments still go to the Stripe account that’s connected.</p>
        : <p className="text-muted-foreground text-xs">To have someone run just one group, open the group and make them its administrator.</p>}
      {state.message && !state.ok && <p role="alert" className="text-destructive text-xs">{state.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant={picked === 'owner' ? 'destructive' : 'default'} disabled={pending || picked === role}>{pending ? 'Saving…' : picked === 'owner' ? `Make ${name} the owner` : 'Save'}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  )
}

/** Saves as soon as it's ticked or unticked. */
export function MembersShare({ on }: { on: boolean }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(setMembersShare, {})
  return (
    <form action={action} className="grid gap-2" aria-busy={pending}>
      <Choice name="on" defaultChecked={on} onChange={(ev) => ev.target.form?.requestSubmit()} hint="Bookings go on those colleagues’ calendars too. If this is off, only owners, administrators and group administrators choose who else hosts.">
        Members can set up event types with their colleagues
      </Choice>
      {!pending && state.message && (state.ok ? <FormMessage state={state} /> : <p role="alert" className="text-destructive text-xs">{state.message}</p>)}
    </form>
  )
}

export function LeaveBusiness({ businessName }: { businessName: string }) {
  const [state, action, pending] = useActionState<TeamState>(leaveBusiness, {})
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="grid grid-cols-1 gap-3">
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      {confirming ? (
        <form action={action} className="grid gap-2">
          <p className="text-sm">Leave {businessName}? Your upcoming bookings with {businessName} are cancelled (paid guests refunded), unless others host them with you. To have them given to someone else, ask the owner to remove you instead. Your hours, calendar and other businesses aren’t affected.</p>
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={pending}>{pending ? 'Leaving…' : `Leave ${businessName}`}</Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Stay</Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => setConfirming(true)}>Leave {businessName}</Button>
      )}
    </div>
  )
}

/** The invite link, with a copy button. Shown once after sending, since only its hash is stored. */
function InviteLink({ url, emailed }: { url: string; emailed?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="grid gap-1.5">
      <div className="flex gap-2">
        <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" className="font-mono text-xs" />
        <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>
      <p className="text-muted-foreground text-xs">{emailed ? 'If they can’t find the email, ask them to check spam, or send them this link yourself. ' : ''}It works once, only for that email address, and expires in 14 days.</p>
    </div>
  )
}

export function InviteForm() {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, {})
  const [role, setRole] = useState(state.values?.role ?? 'coach')
  // A successful invite clears the form for the next one.
  const v = state.ok ? {} : (state.values ?? {})
  return (
    <form action={action} className="grid grid-cols-1 gap-5" key={state.ok ? state.url : 'form'}>
      {state.ok && <div className="grid grid-cols-1 gap-3"><FormMessage state={state} />{state.url && <InviteLink url={state.url} emailed={state.emailed} />}</div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField id="invite-email" name="email" label="Email" type="email" autoComplete="off" required defaultValue={v.email} placeholder="name@example.com" />
        <TextField id="invite-title" name="title" label="Title" optional maxLength={60} defaultValue={v.title} placeholder="Account manager" />
      </div>
      <Field id="invite-role" label="Role">
        <NativeSelect id="invite-role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="coach">{ROLES.coach}</option>
          <option value="admin">{ROLES.admin}</option>
        </NativeSelect>
      </Field>
      {role === 'admin' && <Choice name="coaches" defaultChecked={v.coaches === 'on'}>Also takes calls</Choice>}
      <SaveRow state={state.ok ? {} : state} pending={pending} label="Send invitation" busy="Sending…" />
    </form>
  )
}

export function InvitationActions({ invitationId, email }: { invitationId: string; email: string }) {
  const [resent, resend, resending] = useActionState<InviteState, FormData>(resendInvitation, {})
  const [cancelled, cancel, cancelling] = useActionState<InviteState, FormData>(cancelInvitation, {})
  if (cancelled.ok) return <span className="text-muted-foreground text-xs">{cancelled.message}</span>
  return (
    <div className="grid gap-2 max-sm:pl-9 sm:justify-items-end">
      <div className="flex gap-1">
        <form action={resend}>
          <input type="hidden" name="invitationId" value={invitationId} />
          <Button type="submit" variant="ghost" size="sm" disabled={resending} aria-label={`Send ${email} a new link`}>{resending ? 'Sending…' : 'Send new link'}</Button>
        </form>
        <form action={cancel}>
          <input type="hidden" name="invitationId" value={invitationId} />
          <Button type="submit" variant="ghost" size="sm" disabled={cancelling} aria-label={`Cancel the invitation for ${email}`}>{cancelling ? 'Cancelling…' : 'Cancel'}</Button>
        </form>
      </div>
      {(resent.message || cancelled.message) && !resent.url && <p className={resent.ok ? 'text-muted-foreground text-xs' : 'text-destructive text-xs'}>{resent.message ?? cancelled.message}</p>}
      {resent.ok && resent.url && <div className="w-full max-w-md text-left"><p className="text-muted-foreground mb-1.5 text-xs">{resent.message}</p><InviteLink url={resent.url} emailed={resent.emailed} /></div>}
    </div>
  )
}
