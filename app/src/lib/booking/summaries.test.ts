import { describe, expect, it } from 'vitest'
import { afterSummary, daysText, guestsSummary, priceSummary, questionsSummary, remindersSummary, rulesSummary } from './summaries'

const rules = { minNoticeMinutes: '240', windowDays: '30', bufferBeforeMinutes: '0', bufferAfterMinutes: '0', maxPerDay: '', maxPerWeek: '', maxPerMonth: '' }

describe('what folded settings say', () => {
  it('scheduling rules', () => {
    expect(rulesSummary(rules)).toBe('4 hours’ notice, up to 30 days ahead')
    expect(rulesSummary({ ...rules, minNoticeMinutes: '1440', windowDays: '1', bufferAfterMinutes: '10', maxPerDay: '3' })).toBe('1 day’s notice, up to 1 day ahead, 10 minutes free after, at most 3 a day')
    expect(rulesSummary({ ...rules, maxPerDay: '3', maxPerWeek: '10', maxPerMonth: '30' })).toBe('4 hours’ notice, up to 30 days ahead, at most 3 a day, 10 a week and 30 a month')
    expect(rulesSummary({ ...rules, minNoticeMinutes: '0', bufferBeforeMinutes: '5', bufferAfterMinutes: '5' })).toBe('No notice needed, up to 30 days ahead, 5 minutes free before and after')
    // Half-typed fields are left out rather than shown as NaN.
    expect(rulesSummary({ ...rules, windowDays: '', bufferBeforeMinutes: 'x' })).toBe('4 hours’ notice')
  })
  it('what comes after booking', () => {
    const say = (own: boolean, url: string, links: number) => afterSummary({ own, url, links: Array(links).fill(null) })
    expect([say(false, 'example.com', 0), say(false, '', 2), say(true, 'www.example.com/thanks', 1), say(true, 'exam', 0)]).toEqual(['Our confirmation page', 'Our confirmation page, with 2 links', 'Goes to example.com', 'Goes to your own page'])
  })
  it('days', () => {
    expect(daysText([1, 2, 3, 4, 5])).toBe('weekdays')
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe('every day')
    expect(daysText([0, 5, 1])).toBe('Mon, Fri and Sun')
    expect(daysText([])).toBe('no days yet')
  })
  it('guests', () => {
    expect(guestsSummary({ places: '', others: false, accepts: null })).toBe('One guest at a time, booked right away')
    expect(guestsSummary({ places: '', others: true, accepts: 'you accept' })).toBe('One guest, who can bring others, you accept each booking')
    expect(guestsSummary({ places: '12', others: false, accepts: null })).toBe('Up to 12 guests at a time')
    expect(guestsSummary({ places: '', others: false, accepts: null, listed: false })).toBe('One guest at a time, booked right away, hidden from your booking page')
    expect(guestsSummary({ places: '', others: false, accepts: null, listed: false, client: true })).toBe('Just your client, booked right away')
    expect(guestsSummary({ places: '', others: true, accepts: 'you accept', client: true })).toBe('Your client, who can bring others, you accept each booking')
  })
  it('price', () => {
    expect(priceSummary([''], '24')).toBe('Free')
    expect(priceSummary(['45'], '24')).toBe('$45, refunded up to 24 hours before')
    expect(priceSummary(['45', '90.5'], '0')).toBe('$45–$90.50, refunded until it starts')
  })
  it('questions and reminders', () => {
    expect(questionsSummary(0, false)).toBe('Name and email')
    expect(questionsSummary(4, true)).toBe('Name, email, 4 questions and a note')
    expect(questionsSummary(0, false, { known: true })).toBe('None')
    expect(questionsSummary(2, true, { known: true })).toBe('2 questions and a note')
    expect(questionsSummary(0, true, { known: true })).toBe('A note')
    expect(remindersSummary([])).toBe('None')
    expect(remindersSummary([60, 1440])).toBe('1 day and 1 hour before')
  })
})
