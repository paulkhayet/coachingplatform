import { describe, expect, it } from 'vitest'
import { authCallbackUrl, safeNext } from './validation'
import { linkIn, onboardingFor, wantedLink } from './wanted-link'

describe('the link typed on the home page (D-183)', () => {
  it('is tidied up, for people whose browser didn’t do it as they typed', () => {
    expect(wantedLink('Alex Morgan')).toBe('alex-morgan')
    expect(wantedLink(' alex-morgan- ')).toBe('alex-morgan')
    expect(wantedLink('Zoë & Co.')).toBe('zoe-and-co')
  })

  it('is left out when there’s nothing we could use', () => {
    for (const typed of [undefined, null, '', 'ab', '---', ['alex-morgan', 'sam'], 42]) expect(wantedLink(typed), String(typed)).toBe('')
    expect(onboardingFor('')).toBeUndefined()
  })

  it('is still there after signing up by email or with Google', () => {
    const next = onboardingFor('Alex Morgan')!
    expect(safeNext(next)).toBe('/onboarding?link=alex-morgan')
    for (const via of [undefined, 'google'] as const) {
      const back = new URL(authCallbackUrl('https://www.schedulefa.st', next, via)).searchParams.get('next')!
      expect(linkIn(back)).toBe('alex-morgan')
      expect(wantedLink(new URL(back, 'https://www.schedulefa.st').searchParams.get('link'))).toBe('alex-morgan')
    }
  })

  it('isn’t looked for anywhere else', () => {
    for (const next of [undefined, '/app', '/join/abc', '/onboarding?another=1', '/onboarding?link=ab']) expect(linkIn(next)).toBe('')
  })
})
