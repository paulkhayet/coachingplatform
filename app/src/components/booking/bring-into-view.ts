/** Scrolls to something that has just appeared, but only if it's off the screen or nearly so. */
export function bringIntoView(el: HTMLElement | null) {
  if (!el) return
  const { top } = el.getBoundingClientRect()
  if (top >= 0 && top < window.innerHeight * 0.6) return
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
}
