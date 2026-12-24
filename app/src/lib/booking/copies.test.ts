import { describe, expect, it } from 'vitest'
import { copySlug, copyTitle } from './copies'
import { PAGE_SLUG_PATTERN } from './schemas'

describe('duplicating an event type (D-082)', () => {
  it('names the copy, without piling up', () => {
    expect(copyTitle('Intro call')).toBe('Intro call (copy)')
    expect(copyTitle('Intro call (copy)')).toBe('Intro call (copy)')
    expect(copyTitle('x'.repeat(80))).toHaveLength(80)
  })

  it('finds a free link that’s still allowed', () => {
    expect(copySlug('intro', ['intro'])).toBe('intro-copy')
    expect(copySlug('intro', ['intro', 'intro-copy', 'intro-copy-2'])).toBe('intro-copy-3')
    expect(copySlug('intro-copy', ['intro', 'intro-copy'])).toBe('intro-copy-2')
    for (const slug of ['a', 'copy', '-copy', 'a'.repeat(50), `${'a'.repeat(44)}-${'b'.repeat(5)}`]) {
      const next = copySlug(slug.replace(/^-/, ''), [])
      expect(next).toMatch(PAGE_SLUG_PATTERN)
      expect(next.length).toBeLessThanOrEqual(50)
    }
  })
})
