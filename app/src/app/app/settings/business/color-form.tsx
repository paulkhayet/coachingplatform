'use client'

import { startTransition, useActionState, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { parseColor, shades, type Mode } from '@/lib/brand-color'
import type { OpeningHoursState } from './actions'

/** What the picker opens on before there's a color: ours. */
const OURS = '#3f61ea'

const PAGE: Record<Mode, { label: string; background: string; border: string; color: string }> = {
  light: { label: 'Light', background: '#ffffff', border: '#e5e7eb', color: '#17181c' },
  dark: { label: 'Dark', background: '#131417', border: '#2a2c31', color: '#f5f5f5' },
}

/** How their color looks on a page, worked out the same way the page does it. */
function Preview({ color, mode }: { color: string; mode: Mode }) {
  const s = shades(color, mode)
  const page = PAGE[mode]
  return (
    <div className="grid justify-items-start gap-3 rounded-md border p-4 text-sm" style={{ background: page.background, borderColor: page.border, color: page.color }}>
      <span className="text-xs">{page.label}</span>
      <div className="flex items-center gap-2 font-semibold" aria-hidden="true">
        <span className="grid size-9 place-items-center rounded-full" style={{ background: s.tint, color: s.text }}>14</span>
        <span className="grid size-9 place-items-center rounded-full" style={{ background: s.fill, color: s.on }}>15</span>
        <span className="grid size-9 place-items-center rounded-full" style={{ background: s.tint, color: s.text }}>16</span>
      </div>
      <span className="rounded-md px-3 py-2 font-medium" style={{ background: s.fill, color: s.on }}>Confirm booking</span>
      <span style={{ color: s.text }}>Choose another time</span>
    </div>
  )
}

/** The color of the public pages, embeds and guest emails (D-108). */
export function BrandColorForm({ initial, save }: {
  initial: string | null
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  const [state, action, pending] = useActionState(save, {})
  const [value, setValue] = useState(initial ?? '')
  const color = parseColor(value)
  // Submitted in a transition so React doesn't reset the fields to their old values after saving.
  function submit(typed: string) {
    const form = new FormData()
    form.set('color', typed)
    startTransition(() => action(form))
  }
  return (
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); submit(value) }}>
      <div className="grid gap-1.5">
        <Label htmlFor="brand-color">Color</Label>
        <div className="flex items-center gap-2">
          <input type="color" aria-label="Pick a color" value={color ?? OURS} onChange={(event) => setValue(event.target.value)}
            className="border-input size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1" />
          <Input id="brand-color" name="color" value={value} onChange={(event) => setValue(event.target.value)} placeholder={OURS} maxLength={9}
            autoComplete="off" autoCapitalize="none" spellCheck={false} className="w-32 font-mono" />
        </div>
      </div>
      {color && (
        <div className="grid gap-1.5">
          <div className="grid max-w-lg gap-3 sm:grid-cols-2"><Preview color={color} mode="light" /><Preview color={color} mode="dark" /></div>
          <p className="text-muted-foreground max-w-lg text-xs">Your buttons get black or white text, whichever is easier to read. Links use a darker or lighter shade when they need it.</p>
        </div>
      )}
      {state.message && <Alert variant={state.ok ? 'success' : 'destructive'}><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !value.trim() || color === initial}>{pending ? 'Saving…' : 'Save color'}</Button>
        {initial && <Button type="button" variant="outline" disabled={pending} onClick={() => { setValue(''); submit('') }}>Go back to our color</Button>}
      </div>
    </form>
  )
}
