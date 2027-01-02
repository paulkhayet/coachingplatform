'use client'

import { useEffect, useRef } from 'react'
import { SubmitButton } from '@/components/submit-button'

/** Presses its own button, once. It's a form and not a redirect, so nothing that only looks at the page can start a payment. */
export function GoOn({ go, children }: { go: (form: FormData) => Promise<void>; children: React.ReactNode }) {
  const form = useRef<HTMLFormElement>(null)
  const pressed = useRef(false)
  useEffect(() => {
    if (pressed.current) return
    pressed.current = true
    form.current?.requestSubmit()
  }, [])
  return <form ref={form} action={go} className="grid justify-items-center">{children}<SubmitButton pendingLabel="Opening…">Continue</SubmitButton></form>
}
