import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { READABLE, brandCss, contrast, mix, parseColor, shades } from './brand-color'

describe('the host’s own color (D-108)', () => {
  it('reads a color however it’s typed, and nothing else', () => {
    expect(['#FACC15', 'facc15', ' #facc15 '].map(parseColor)).toEqual(['#facc15', '#facc15', '#facc15'])
    expect(parseColor('#0a8')).toBe('#00aa88')
    for (const bad of ['', 'red', '#12345', '#1234567', 'rgb(1,2,3)', '#fff}body{display:none', null, 3]) expect(parseColor(bad)).toBeNull()
  })

  it('measures contrast the standard way', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })

  // Every color worth trying: 9 steps of red, green and blue, including black, white and the grays between.
  const steps = Array.from({ length: 9 }, (_, i) => Math.min(255, i * 32))
  const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`)))

  it.each([
    ['light', ['#ffffff', '#f3f4f6'], '#ffffff', 0.1],
    ['dark', ['#131417', '#0c0d0f', '#202225'], '#131417', 0.22],
  ] as const)('keeps text readable whatever they pick, in %s', (mode, grounds, page, tint) => {
    const bad = colors.filter((color) => {
      const s = shades(color, mode)
      return contrast(s.on, s.fill) < READABLE
        || [...grounds, s.tint, mix(s.fill, page, Math.max(tint, 0.15))].some((g) => contrast(s.text, g) < READABLE)
        || contrast(s.fill, page) < 1.4
    })
    expect(bad).toEqual([])
  })

  it('leaves their color alone on buttons unless it would vanish into the page', () => {
    for (const color of ['#facc15', '#dc2626', '#0f766e', '#1e3a8a']) expect([shades(color, 'light').fill, shades(color, 'dark').fill]).toEqual([color, color])
    expect(shades('#ffffff', 'light').fill).not.toBe('#ffffff')
    expect(shades('#000000', 'dark').fill).not.toBe('#000000')
    expect(shades('#facc15', 'light').on).toBe('#000000')
    expect(shades('#1e3a8a', 'light').on).toBe('#ffffff')
  })

  it('is written as plain CSS, over the names the pages use', () => {
    const css = brandCss('#0f766e')
    expect(css).toMatch(/^html:root\{(--[a-z-]+:#[0-9a-f]{6};?)+\}html\.dark\{(--[a-z-]+:#[0-9a-f]{6};?)+\}$/)
    const globals = readFileSync(path.resolve(import.meta.dirname, '../app/globals.css'), 'utf8')
    for (const name of new Set(css.match(/--[a-z-]+/g))) expect(globals, name).toContain(name)
  })
})
