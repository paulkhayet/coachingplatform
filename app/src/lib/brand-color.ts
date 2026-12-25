// The host's own color (D-108): on their booking pages, embeds and emails to guests. They pick any color, and
// everything else is worked out from it here, so that text stays readable in light and dark. Shared by the
// pages, the emails and the preview in Settings.

export type Mode = 'light' | 'dark'

export interface Shades {
  /** Buttons and the chosen day: their color, moved only if it would vanish into the page. */
  fill: string
  /** Text on `fill`. */
  on: string
  /** Links, and other text in their color. */
  text: string
  /** The pale background of days with open times. `text` is readable on it. */
  tint: string
}

/** What normal text needs against its background (WCAG AA). */
export const READABLE = 4.5
/** Below this, a button can't be told from the page around it. */
const VISIBLE = 1.4

/** The backgrounds color is shown on, from globals.css. The first is behind the tint. */
const PAGES: Record<Mode, { grounds: string[]; away: string; tint: number }> = {
  light: { grounds: ['#ffffff', '#f3f4f6'], away: '#000000', tint: 0.1 },
  dark: { grounds: ['#131417', '#0c0d0f', '#202225'], away: '#ffffff', tint: 0.22 },
}

/** `#rrggbb`, from what someone typed or picked, or null when it isn't a color. */
export function parseColor(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(input.trim())?.[1]?.toLowerCase()
  if (!hex) return null
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}`
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** `share` of `color` over `under`, as a browser would paint it. */
export function mix(color: string, under: string, share: number) {
  const [a, b] = [channels(color), channels(under)]
  return `#${a.map((c, i) => Math.round(c * share + b[i]! * (1 - share)).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** How far apart two colors are, from 1 (the same) to 21 (black and white). */
export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light! + 0.05) / (dark! + 0.05)
}

/** The nearest color to `color`, on the way to `toward`, that stands out enough from every background. */
function moved(color: string, toward: string, grounds: string[], enough: number) {
  for (let share = 0; share < 1; share += 0.02) {
    const candidate = mix(toward, color, share)
    if (grounds.every((g) => contrast(candidate, g) >= enough)) return candidate
  }
  return toward
}

export function shades(color: string, mode: Mode): Shades {
  const { grounds, away, tint } = PAGES[mode]
  const page = grounds[0]!
  const fill = moved(color, away, [page], VISIBLE)
  return {
    fill,
    // One of the two is always readable: no color is close to both black and white.
    on: contrast('#ffffff', fill) >= READABLE ? '#ffffff' : '#000000',
    tint: mix(fill, page, tint),
    // A day's tint gets a little stronger under the pointer.
    text: moved(fill, away, [...grounds, mix(fill, page, Math.max(tint, 0.15))], READABLE),
  }
}

/** The color as CSS for a whole page. Only ever made of `#rrggbb` values. */
export function brandCss(color: string) {
  const rule = (selector: string, s: Shades) =>
    `${selector}{--primary:${s.fill};--primary-foreground:${s.on};--primary-text:${s.text};--accent:${s.tint};--accent-foreground:${s.text};--ring:${s.text}}`
  return rule('html:root', shades(color, 'light')) + rule('html.dark', shades(color, 'dark'))
}
