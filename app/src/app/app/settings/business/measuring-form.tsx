'use client'

import { startTransition, useActionState, useState } from 'react'
import { TextField } from '@/components/ui/field'
import { SaveRow } from '@/components/ui/save-row'
import type { MeasuringState } from './actions'

/** The host's own Google Analytics and Meta Pixel (D-164). Blank turns either off. */
export function MeasuringForm({ initial, save }: { initial: { ga: string; pixel: string }; save: (state: MeasuringState, form: FormData) => Promise<MeasuringState> }) {
  const [state, action, pending] = useActionState(save, {})
  const [ga, setGa] = useState(initial.ga)
  const [pixel, setPixel] = useState(initial.pixel)
  const same = ga.trim().toUpperCase() === initial.ga && pixel.trim() === initial.pixel
  const plain = { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } as const
  return (
    <form className="grid grid-cols-1 gap-4" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); startTransition(() => action(form)) }}>
      <div className="grid gap-4 sm:max-w-lg">
        <TextField id="ga" name="ga" label="Google Analytics measurement ID" placeholder="G-ABC123DEF4" maxLength={40} value={ga} onChange={(ev) => setGa(ev.target.value)} error={state.errors?.ga} hint="In Google Analytics, under Admin → Data streams." {...plain} />
        <TextField id="pixel" name="pixel" label="Meta Pixel ID" placeholder="123456789012345" inputMode="numeric" maxLength={40} value={pixel} onChange={(ev) => setPixel(ev.target.value)} error={state.errors?.pixel} hint="In Meta Events Manager, under Data sources. It’s also called a dataset ID." {...plain} />
      </div>
      <div className="text-muted-foreground grid max-w-lg gap-2 text-xs">
        <p>Guests are asked first, and nothing loads until they say yes. The exceptions are the United States, Canada outside Quebec, Australia and New Zealand, where visits are counted unless they turn it off.</p>
        <p>You get the page they opened, the campaign or website they came from, and when they book: “booking_made” in Google Analytics and “Schedule” in Meta. Never their name, email, answers or private links.</p>
      </div>
      <SaveRow state={state} pending={pending} disabled={same} variant={same ? 'outline' : undefined} />
    </form>
  )
}
