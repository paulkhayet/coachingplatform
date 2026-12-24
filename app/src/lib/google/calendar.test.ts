import { beforeEach, describe, expect, it, vi } from 'vitest'

const calendarApi = vi.hoisted(() => vi.fn())
vi.mock('./server', () => ({
  calendarApi,
  GoogleCalendarError: class extends Error {
    constructor(message: string, readonly status: number) {
      super(message)
    }
  },
}))

import { bookingEventId, createBookingEvent, deleteBookingEvent, forgetBusyTimes, recentBusyTimes, updateBookingEvent } from './calendar'
import { GoogleCalendarError } from './server'

const booking = {
  summary: '30-minute meeting with Jo', start: new Date('2027-01-05T17:00:00Z'), end: new Date('2027-01-05T17:30:00Z'), timeZone: 'America/Los_Angeles',
  attendees: [{ email: 'jo@example.com' }], bookingId: 'b1', notify: true,
}
const body = (call: number) => JSON.parse(calendarApi.mock.calls[call][2].body)

describe('Google Meet links on booking events (D-078)', () => {
  beforeEach(() => {
    calendarApi.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('asks Google for a link and returns it', async () => {
    calendarApi.mockResolvedValueOnce({ id: 'e1', hangoutLink: 'https://meet.google.com/abc' })
    expect(await createBookingEvent('u1', 'primary', { ...booking, meet: true })).toEqual({ id: 'e1', meetUrl: 'https://meet.google.com/abc' })
    expect(calendarApi.mock.calls[0][1]).toBe('/calendars/primary/events?sendUpdates=all&conferenceDataVersion=1')
    expect(body(0).conferenceData).toEqual({ createRequest: { requestId: 'b1', conferenceSolutionKey: { type: 'hangoutsMeet' } } })
  })

  it('doesn’t ask for one on other bookings', async () => {
    calendarApi.mockResolvedValueOnce({ id: 'e1', hangoutLink: 'https://meet.google.com/added-by-google' })
    expect(await createBookingEvent('u1', 'primary', booking)).toEqual({ id: 'e1', meetUrl: null })
    expect(body(0)).not.toHaveProperty('conferenceData')
  })

  it('waits for a link Google is still making', async () => {
    const pending = { id: 'e1', conferenceData: { createRequest: { status: { statusCode: 'pending' } } } }
    calendarApi.mockResolvedValueOnce(pending).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'e1', conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://meet.google.com/late' }] } })
    vi.useFakeTimers()
    const made = createBookingEvent('u1', 'primary', { ...booking, meet: true })
    await vi.runAllTimersAsync()
    vi.useRealTimers()
    expect(await made).toEqual({ id: 'e1', meetUrl: 'https://meet.google.com/late' })
  })

  it('still adds the event when the calendar can’t make links', async () => {
    calendarApi.mockRejectedValueOnce(new GoogleCalendarError('no Meet here', 400)).mockResolvedValueOnce({ id: 'e2' })
    expect(await createBookingEvent('u1', 'primary', { ...booking, meet: true })).toEqual({ id: 'e2', meetUrl: null })
    expect(body(1)).not.toHaveProperty('conferenceData')

    calendarApi.mockResolvedValueOnce({ id: 'e3', conferenceData: { createRequest: { status: { statusCode: 'failure' } } } })
    expect(await createBookingEvent('u1', 'primary', { ...booking, meet: true })).toEqual({ id: 'e3', meetUrl: null })
  })

  it('doesn’t try twice after any other failure, which could add two events', async () => {
    calendarApi.mockRejectedValueOnce(new GoogleCalendarError('busy', 503))
    await expect(createBookingEvent('u1', 'primary', { ...booking, meet: true })).rejects.toThrow('busy')
    expect(calendarApi).toHaveBeenCalledTimes(1)
  })

  it('leaves the link alone when a booking moves', async () => {
    calendarApi.mockResolvedValueOnce({})
    await updateBookingEvent('u1', 'primary', 'e1', { ...booking, meet: true })
    expect(calendarApi.mock.calls[0][1]).not.toContain('conferenceDataVersion')
    expect(body(0)).not.toHaveProperty('conferenceData')
  })
})

describe('asking Google again (D-092)', () => {
  const id = '0c6f1f0e-93a5-4a0f-9f0e-2f6f3a1b2c3d'
  const again = { ...booking, bookingId: id, attendees: [] }
  const there = `/calendars/primary/events/${bookingEventId(id)}`
  beforeEach(() => { calendarApi.mockReset() })

  it('gives each booking one event, with an ID Google accepts', async () => {
    calendarApi.mockResolvedValueOnce({ id: bookingEventId(id) })
    await createBookingEvent('u1', 'primary', again)
    expect(body(0).id).toBe('0c6f1f0e93a54a0f9f0e2f6f3a1b2c3d')
    expect(body(0).id).toMatch(/^[a-v0-9]{5,1024}$/)
  })

  it('takes over the event from an attempt it never heard back from, and keeps the guest on it', async () => {
    calendarApi.mockRejectedValueOnce(new GoogleCalendarError('exists', 409))
      .mockResolvedValueOnce({ id: 'e1', status: 'confirmed', attendees: [{ email: 'jo@example.com' }] })
      .mockResolvedValueOnce({ id: 'e1', hangoutLink: 'https://meet.google.com/abc' })
    expect(await createBookingEvent('u1', 'primary', { ...again, meet: true })).toEqual({ id: 'e1', meetUrl: 'https://meet.google.com/abc', alreadyInvited: true })
    expect(calendarApi.mock.calls[2].slice(1)).toMatchObject([`${there}?sendUpdates=all&conferenceDataVersion=1`, { method: 'PUT' }])
    expect(body(2)).toMatchObject({ status: 'confirmed', attendees: [{ email: 'jo@example.com' }], conferenceData: { createRequest: { requestId: id } } })
  })

  it('brings back a deleted event without inviting anyone who has a file', async () => {
    calendarApi.mockRejectedValueOnce(new GoogleCalendarError('exists', 409))
      .mockResolvedValueOnce({ id: 'e1', status: 'cancelled', attendees: [{ email: 'jo@example.com' }] }).mockResolvedValueOnce({ id: 'e1' })
    expect(await createBookingEvent('u1', 'primary', again)).toEqual({ id: 'e1', meetUrl: null })
    expect(body(2)).toMatchObject({ status: 'confirmed', attendees: [] })
  })

  it('says when an event to move is gone, and is happy when one to remove is', async () => {
    calendarApi.mockRejectedValueOnce(new GoogleCalendarError('gone', 404)).mockRejectedValueOnce(new GoogleCalendarError('gone', 410)).mockRejectedValue(new GoogleCalendarError('busy', 503))
    expect(await updateBookingEvent('u1', 'primary', 'e1', again)).toBe(false)
    await expect(deleteBookingEvent('u1', 'primary', 'e1')).resolves.toBeUndefined()
    await expect(updateBookingEvent('u1', 'primary', 'e1', again)).rejects.toThrow('busy')
    await expect(deleteBookingEvent('u1', 'primary', 'e1')).rejects.toThrow('busy')
  })
})

describe('remembering busy times (D-079)', () => {
  const at = (time: string) => new Date(`2027-01-05T${time}Z`)
  const until = new Date('2027-02-05T09:00:00Z')
  const answer = { calendars: { primary: { busy: [{ start: '2027-01-06T10:00:00Z', end: '2027-01-06T11:00:00Z' }] } } }

  beforeEach(() => {
    calendarApi.mockReset().mockResolvedValue(answer)
    vi.useFakeTimers()
    forgetBusyTimes('u1')
    forgetBusyTimes('u2')
    return () => vi.useRealTimers()
  })

  it('asks Google once for visits in the same minute, covering whole days', async () => {
    const [a, b] = await Promise.all([recentBusyTimes('u1', ['x', 'y'], at('09:00:00'), until), recentBusyTimes('u1', ['y', 'x'], at('09:00:05'), until)])
    expect(a).toEqual([{ start: new Date('2027-01-06T10:00:00Z'), end: new Date('2027-01-06T11:00:00Z') }])
    expect(b).toBe(a)
    expect(calendarApi).toHaveBeenCalledTimes(1)
    expect(body(0)).toMatchObject({ timeMin: '2027-01-05T00:00:00.000Z', timeMax: '2027-02-06T00:00:00.000Z' })
    vi.advanceTimersByTime(60_000)
    await recentBusyTimes('u1', ['x', 'y'], at('09:01:00'), until)
    expect(calendarApi).toHaveBeenCalledTimes(2)
  })

  it('keeps people and calendar choices apart', async () => {
    await recentBusyTimes('u1', ['x'], at('09:00:00'), until)
    await recentBusyTimes('u2', ['x'], at('09:00:00'), until)
    await recentBusyTimes('u1', ['x', 'y'], at('09:00:00'), until)
    expect(calendarApi).toHaveBeenCalledTimes(3)
  })

  it('forgets when a booking changes the calendar', async () => {
    await recentBusyTimes('u1', ['x'], at('09:00:00'), until)
    await updateBookingEvent('u1', 'primary', 'e1', booking)
    await recentBusyTimes('u1', ['x'], at('09:00:00'), until)
    expect(calendarApi).toHaveBeenCalledTimes(3)
  })

  it('never remembers a failure', async () => {
    calendarApi.mockRejectedValueOnce(new Error('offline'))
    await expect(recentBusyTimes('u1', ['x'], at('09:00:00'), until)).rejects.toThrow('offline')
    expect(await recentBusyTimes('u1', ['x'], at('09:00:00'), until)).toHaveLength(1)
  })
})
