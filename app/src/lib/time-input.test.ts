import { describe, expect, it } from 'vitest'
import { clockLabel, readTime } from './time-input'

describe('typed times (D-110)', () => {
  it('reads the ways people write a time', () => {
    for (const [typed, minutes] of [['9', 540], ['9am', 540], ['9 AM', 540], ['9:15', 555], ['915', 555], ['9:15 a.m.', 555], ['12', 720], ['noon', 720], ['2', 840], ['2:30p', 870], ['17:30', 1050], ['1730', 1050], ['09:00', 540], ['0:30', 30], ['12am', 0], ['midnight', 0]] as const) expect(readTime(typed), typed).toBe(minutes)
  })
  it('guesses the end of a range from where it starts', () => {
    expect(readTime('5', 540)).toBe(1020)
    expect(readTime('11', 540)).toBe(660)
    expect(readTime('9', 540)).toBe(1260)
    expect(readTime('12am', 540)).toBe(1440)
    expect(readTime('24:00', 540)).toBe(1440)
  })
  it('turns down what isn’t a time', () => {
    for (const typed of ['', 'soon', '25', '9:75', '13pm', '0am', '24:30', '9:1']) expect(readTime(typed), typed).toBeNull()
  })
  it('writes them back', () => {
    expect([0, 540, 720, 1050, 1440].map(clockLabel)).toEqual(['12:00 AM', '9:00 AM', '12:00 PM', '5:30 PM', '12:00 AM'])
  })
})
