import { describe, expect, it } from 'vitest'
import { prefillFrom, prefillQuery } from './prefill'

describe('pre-filled links (D-107)', () => {
  const read = (address: string) => prefillFrom(Object.fromEntries(new URL(address, 'https://x.test').searchParams))

  it('fill in what the link says', () => {
    expect(read('/ada/intro?name=Zo%C3%AB%20Li&email=zoe@example.com')).toEqual({ name: 'Zoë Li', email: 'zoe@example.com' })
    expect(read('/ada/intro?name=Zo%C3%AB+Li')).toEqual({ name: 'Zoë Li', email: '' })
    expect(read('/ada/intro')).toEqual({ name: '', email: '' })
    expect(prefillFrom({ name: ['Ann', 'Bo'], email: undefined })).toEqual({ name: 'Ann', email: '' })
  })

  it('keep a plus in an email address, encoded or not', () => {
    expect(read('/ada/intro?email=zoe+work@example.com').email).toBe('zoe+work@example.com')
    expect(read('/ada/intro?email=zoe%2Bwork@example.com').email).toBe('zoe+work@example.com')
  })

  it('leave out what the form wouldn’t take, like a mail merge that went wrong', () => {
    expect(read('/ada/intro?email={{email}}').email).toBe('')
    expect(read('/ada/intro?email=zoe@').email).toBe('')
    expect(read(`/ada/intro?name=${'x'.repeat(121)}`).name).toBe('')
    expect(read('/ada/intro?name=%20Zo%C3%AB%0A%E2%80%AELi%20').name).toBe('Zoë Li')
  })

  it('go along to the next page', () => {
    const details = { name: 'Zoë & Li', email: 'zoe+work@example.com' }
    expect(read(`/ada/intro${prefillQuery(details)}`)).toEqual(details)
    expect(prefillQuery({ name: '', email: '' })).toBe('')
  })
})
