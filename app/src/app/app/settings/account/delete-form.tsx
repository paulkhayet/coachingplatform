'use client'

import { useActionState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { deleteMyAccount } from './actions'

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(deleteMyAccount, {})
  return (
    <form action={action} className="grid grid-cols-1 gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="confirm">Type <span className="font-semibold">{email}</span> to confirm</Label>
        <Input id="confirm" name="confirm" autoComplete="off" autoCapitalize="none" spellCheck={false} className="max-w-sm" required />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <Button type="submit" variant="destructive" className="justify-self-start" disabled={pending}>{pending ? 'Deleting…' : 'Delete my account for good'}</Button>
    </form>
  )
}
