/** Scrolls to something that has just appeared, but only if it's off the screen or nearly so. Its scroll margin says how much of the top is covered. */
export function bringIntoView(el: HTMLElement | null) {
  if (!el) return
  const { top } = el.getBoundingClientRect()
  if (top >= (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) && top < window.innerHeight * 0.6) return
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
}
