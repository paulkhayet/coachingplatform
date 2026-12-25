import { z } from 'zod'

// When an event type reminds its guests (D-104), in minutes before it starts. Safe to use in the browser.

export const MAX_REMINDERS = 3
export const MAX_REMINDER_NOTE = 500

/** A day before: what every event type does until its host chooses something else. */
export const DEFAULT_REMINDERS = [1440]

/** What hosts choose from. The database takes anything from 30 minutes to 30 days. */
export const REMINDER_TIMES = [30, 60, 120, 240, 720, 1440, 2880, 4320, 10080]

export const remindersSchema = z.array(z.number().int().min(30, 'Choose a time from the list').max(43_200, 'Choose a time from the list')).max(MAX_REMINDERS, `Send at most ${MAX_REMINDERS} reminders`)

/** Longest before first, without repeats. */
export const tidyReminders = (minutes: number[]) => [...new Set(minutes)].sort((a, b) => b - a)

/** What's saved: null for the usual day before, so an event type nobody changed keeps following that. */
export function remindersToSave(minutes: number[]): number[] | null {
  const tidy = tidyReminders(minutes)
  return tidy.join() === DEFAULT_REMINDERS.join() ? null : tidy
}

/** "30 minutes", "2 hours", "1 day", "1 week" */
export function reminderLabel(minutes: number) {
  const [n, unit] = minutes % 10_080 === 0 ? [minutes / 10_080, 'week'] : minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute']
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}
