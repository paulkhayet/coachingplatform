import type { FormEvent } from 'react'

/**
 * For a form's onReset. React resets a form after its action runs, which puts every menu, checkbox and radio
 * button back to how it started, and that wrong choice would be saved next time. This keeps what was chosen.
 */
export function keepChoices(event: FormEvent<HTMLFormElement>) {
  // The event comes just before the reset, so the form still holds the choices.
  const menus = [...event.currentTarget.querySelectorAll('select')].map((el) => [el, el.value] as const)
  const boxes = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input[type=checkbox], input[type=radio]')].map((el) => [el, el.checked] as const)
  queueMicrotask(() => {
    for (const [el, value] of menus) el.value = value
    for (const [el, checked] of boxes) el.checked = checked
  })
}
