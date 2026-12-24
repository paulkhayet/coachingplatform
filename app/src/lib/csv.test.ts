import { describe, expect, it } from 'vitest'
import { csv } from './csv'

describe('csv', () => {
  it('quotes cells and defuses spreadsheet formulas', () => {
    expect(csv([['Name', 'Amount'], ['Hale, Marcus', '-45.00'], ['=HYPERLINK("x")', 12], ['Line\nbreak "q"', null]]))
      .toBe('Name,Amount\r\n"Hale, Marcus",-45.00\r\n"\'=HYPERLINK(""x"")",12\r\n"Line\nbreak ""q""",\r\n')
  })
})
