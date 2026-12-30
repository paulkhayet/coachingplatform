'use client'

import { useActionState, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { SaveRow } from '@/components/ui/save-row'
import { saveAccess } from '../actions'

export interface PersonAccess { id: string; canEdit: boolean }

const key = (list: PersonAccess[]) => list.map((a) => `${a.id}${a.canEdit}`).sort().join()

/** Lets colleagues see how one event type is doing, or change it (D-156). */
export function AccessForm({ pageId, people, access, always }: { pageId: string; /** Everyone it could be given to. */ people: { id: string; name: string }[]; access: PersonAccess[]; /** Who can change it without this. */ always: string }) {
  const [state, action, pending] = useActionState(saveAccess.bind(null, pageId), {})
  const [now, setNow] = useState(access)
  // What's saved can change from elsewhere on this page too, such as by sharing it with colleagues.
  const [saved, setSaved] = useState(key(access))
  if (saved !== key(access)) {
    setSaved(key(access))
    setNow(access)
  }
  const nameOf = new Map(people.map((p) => [p.id, p.name]))
  const others = people.filter((p) => !now.some((a) => a.id === p.id))
  const changed = key(now) !== saved
  return (
    <Card>
      <CardHeader>
        <CardTitle>Who else has access</CardTitle>
        <CardDescription>{always} can always change this. You can let someone else change it too, or just see its bookings in Analytics.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid grid-cols-1 gap-4">
          <input type="hidden" name="people" value={JSON.stringify(now)} />
          {now.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {now.map((a) => (
                <li key={a.id} className="flex items-center gap-2 py-2 pr-2 pl-3.5">
                  <span className="min-w-0 flex-1 text-sm break-words">{nameOf.get(a.id)}</span>
                  <NativeSelect aria-label={`What ${nameOf.get(a.id)} can do`} className="w-32 shrink-0" value={a.canEdit ? 'edit' : 'see'} onChange={(ev) => { const canEdit = ev.target.value === 'edit'; setNow((list) => list.map((x) => (x.id === a.id ? { ...x, canEdit } : x))) }}>
                    <option value="see">Can see</option>
                    <option value="edit">Can change</option>
                  </NativeSelect>
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Take away ${nameOf.get(a.id)}’s access`} onClick={() => setNow((list) => list.filter((x) => x.id !== a.id))}><X /></Button>
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <NativeSelect aria-label="Add someone" className="max-w-xs" value="" onChange={(ev) => { const id = ev.target.value; if (id) setNow((list) => [...list, { id, canEdit: false }]) }}>
              <option value="">Add someone…</option>
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          )}
          {(changed || state.message) && <SaveRow state={changed && state.ok ? {} : state} pending={pending} disabled={!changed} label="Save access" />}
        </form>
      </CardContent>
    </Card>
  )
}
