import type { FormEvent } from 'react'

/**
 * For a form's onReset. React resets a form after its action runs, which puts every menu back on the option
 * it started with, and that wrong one would be saved next time. This keeps what was chosen.
 */
export function keepSelects(event: FormEvent<HTMLFormElement>) {
  // The event comes just before the reset, so the menus still hold the choices.
  const chosen = [...event.currentTarget.querySelectorAll('select')].map((el) => [el, el.value] as const)
  queueMicrotask(() => { for (const [el, value] of chosen) el.value = value })
}
