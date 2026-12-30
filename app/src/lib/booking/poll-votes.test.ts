import { describe, expect, it } from 'vitest'
import { canText, MAX_POLL_TIMES, readPollTimes, tally, type Vote } from './poll-votes'

const now = new Date('2027-01-04T12:00:00Z')
const [a, b, c] = ['2027-01-05T09:00:00.000Z', '2027-01-05T10:00:00.000Z', '2027-01-06T09:00:00.000Z']
const vote = (name: string, ...times: string[]): Vote => ({ id: name, name, email: `${name}@example.com`, times })

describe('times for a poll (D-170)', () => {
  it('puts them in order, once each', () => {
    expect(readPollTimes([c, a, b, a], now)).toEqual({ times: [a, b, c] })
  })
  it('says what’s wrong', () => {
    expect(readPollTimes([], now).error).toBe('Pick at least one time')
    expect(readPollTimes('nonsense', now).error).toBe('Pick at least one time')
    expect(readPollTimes([a, 'tomorrow'], now).error).toBe('Pick at least one time')
    expect(readPollTimes(['2027-01-04T11:00:00Z', a], now).error).toMatch(/has passed/)
    expect(readPollTimes(['2027-06-01T11:00:00Z'], now).error).toMatch(/next 60 days/)
    expect(readPollTimes(Array.from({ length: MAX_POLL_TIMES + 1 }, (_, i) => new Date(Date.parse(a) + i * 3600_000).toISOString()), now).error).toMatch(/at most 30/)
  })
})

describe('counting answers', () => {
  const votes = [vote('ana', a, b), vote('ben', b), vote('cy')]
  it('knows who can make each one, and which is best', () => {
    const t = tally([a, b, c], votes)
    expect(t.map((x) => [x.can.map((v) => v.name), x.cannot.map((v) => v.name), x.best])).toEqual([[['ana'], ['ben', 'cy'], false], [['ana', 'ben'], ['cy'], true], [[], ['ana', 'ben', 'cy'], false]])
  })
  it('never calls a time that’s gone, or one nobody can make, the best', () => {
    expect(tally([a, b, c], votes, new Set([a, c])).map((x) => x.best)).toEqual([true, false, false])
    expect(tally([a, c], [vote('cy')]).some((x) => x.best)).toBe(false)
  })
  it('puts it in words', () => {
    expect([canText(0, 0), canText(0, 3), canText(2, 3), canText(3, 3), canText(1, 1)]).toEqual(['No answers yet', 'Nobody can make it', '2 of 3 can make it', 'All 3 can make it', '1 person can make it'])
  })
})
