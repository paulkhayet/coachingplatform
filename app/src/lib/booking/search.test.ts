import { describe, expect, it } from 'vitest'
import { guestFilter, searchWords } from './search'

describe('searching bookings (D-093)', () => {
  it('splits what was typed into words', () => {
    expect(searchWords('  Gus   guest@example.com ')).toEqual(['Gus', 'guest@example.com'])
    expect(searchWords(undefined)).toEqual([])
    expect(searchWords('a b c d e f g h')).toHaveLength(6)
  })

  it('looks in the name and the email', () => {
    expect(guestFilter('gus')).toBe('guest_name.ilike."%gus%",guest_email.ilike."%gus%"')
  })

  it('treats special characters as plain text', () => {
    // An underscore means "any character" to LIKE; escaped once for LIKE and again for the quoted value.
    expect(guestFilter('a_b').split(',')[0]).toBe('guest_name.ilike."%a\\\\_b%"')
    expect(guestFilter('50%').split(',')[0]).toBe('guest_name.ilike."%50\\\\%%"')
    expect(guestFilter('*').split(',')[0]).toBe('guest_name.ilike."%_%"')
    // Can't close the value and add a filter of its own.
    expect(guestFilter('x",status.eq.expired,guest_name.ilike."')).toBe('guest_name.ilike."%x\\",status.eq.expired,guest\\\\_name.ilike.\\"%",guest_email.ilike."%x\\",status.eq.expired,guest\\\\_name.ilike.\\"%"')
  })
})
