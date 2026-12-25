import { Alert, AlertDescription, FormMessage } from './alert'
import { Button } from './button'

/** The end of a form: what went wrong, if something did, then the button with a quiet "Saved" beside it. */
export function SaveRow({ state, pending, label = 'Save', busy = 'Saving…', variant, disabled = false, children }: { state: { ok?: boolean; message?: string }; pending: boolean; label?: string; busy?: string; variant?: 'outline'; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {state.message && !state.ok && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button type="submit" variant={variant} disabled={pending || disabled}>{pending ? busy : label}</Button>
        {!pending && state.ok && <FormMessage state={state} />}
        {children}
      </div>
    </div>
  )
}
