import { describe, expect, it } from 'vitest'
import { eventPreview, hostPreview } from './preview'

describe('link previews (D-098)', () => {
  const intro = { page: { title: 'Intro call', durationMinutes: 30, priceCents: null, lengths: [] as { minutes: number; priceCents: null }[] }, business: { name: 'Reyes Group' }, hostName: 'Ada Reyes' }

  it('say what the meeting is, how long, and who with', () => {
    expect(eventPreview(intro, false)).toEqual({
      title: 'Intro call · Reyes Group',
      description: '30 minutes with Ada Reyes. Pick a time that suits you.',
      openGraph: { title: 'Intro call · Reyes Group', description: '30 minutes with Ada Reyes. Pick a time that suits you.', type: 'website', siteName: 'schedulefa.st' },
    })
    expect(eventPreview({ ...intro, hostName: 'someone from Reyes Group' }, false).description).toBe('30 minutes with someone from Reyes Group. Pick a time that suits you.')
    const choice = { ...intro.page, lengths: [{ minutes: 30, priceCents: null }, { minutes: 60, priceCents: null }] }
    expect(eventPreview({ ...intro, page: choice }, false).description).toBe('30 or 60 minutes with Ada Reyes. Pick a time that suits you.')
  })

  it('leave our name off on paid plans', () => {
    for (const p of [eventPreview(intro, true), hostPreview({ name: 'Ada', about: null }, true)]) {
      expect(p.title).toHaveProperty('absolute')
      expect(JSON.stringify(p)).not.toContain('schedulefa.st')
    }
  })

  it('use the host’s own words for their main link, cut at a word', () => {
    expect(hostPreview({ name: 'Ada', about: ' I help teams\n\nhire well. ' }, false).description).toBe('I help teams hire well.')
    for (const about of [null, '', '  \n ']) expect(hostPreview({ name: 'Ada', about }, false).description).toBe('Choose a meeting and pick a time that suits you.')
    const long = hostPreview({ name: 'Ada', about: 'interviewing '.repeat(30) }, false).description!
    expect(long.length).toBeLessThanOrEqual(161)
    expect(long).toMatch(/ interviewing…$/)
  })
})
