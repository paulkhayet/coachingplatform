import { describe, expect, it } from 'vitest'
import { GUIDES } from './guides'
import { entry, search } from './search'

const entries = GUIDES.map(entry)
const first = (asked: string) => search(entries, asked)[0]?.name

describe('search', () => {
  it('finds a guide by its title, while it’s being typed', () => {
    expect(first('Share your link')).toBe('share-your-link')
    expect(first('share your li')).toBe('share-your-link')
  })
  it('copes with other people’s words for things', () => {
    expect(first('pricing')).toBe('plans')
    expect(first('email signature')).toBe('share-your-link')
  })
  it('puts the guide that’s about it first', () => {
    const asked = { reschedule: 'change-a-booking', refund: 'refunds', 'cancel a booking': 'find-bookings', 'delete account': 'your-data', price: 'charge-for-a-booking', 'round robin': 'share-an-event-type', coupons: 'discount-codes', 'who pays the fees': 'fees', vacation: 'days-off', 'lunch break': 'weekly-hours', embed: 'put-it-on-your-website', 'no show': 'no-shows' }
    for (const [words, name] of Object.entries(asked)) expect(search(entries, words)[0], words).toMatchObject({ name })
    // At the top, not partway down.
    expect(search(entries, 'reschedule')[0].part).toBeUndefined()
  })
  it('points to the heading that answers it', () => {
    expect(search(entries, 'link is taken')[0]).toMatchObject({ name: 'set-up', part: { id: 'your-link-is-taken' } })
  })
  it('needs every word to be somewhere', () => expect(search(entries, 'share zebra')).toEqual([]))
  it('says nothing about nothing', () => expect(search(entries, '  ')).toEqual([]))
})
