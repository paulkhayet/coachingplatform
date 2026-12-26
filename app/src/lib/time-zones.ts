// Any IANA time zone works for hosts and guests (D-077). Browsers and Postgres disagree on which names are
// current (Asia/Calcutta or Asia/Kolkata), so a zone is checked by whether it can be used, not against a list.

import { plainTime } from './booking/when'

export const US_TIME_ZONES = [
  { value: 'America/New_York', label: 'Eastern Time' },
  { value: 'America/Chicago', label: 'Central Time' },
  { value: 'America/Denver', label: 'Mountain Time' },
  { value: 'America/Phoenix', label: 'Arizona (no daylight saving)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time' },
  { value: 'America/Anchorage', label: 'Alaska Time' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time' },
] as const

/** The rest of the short list guests choose from. */
export const WORLD_ZONES = [
  { value: 'America/Halifax', label: 'Atlantic Time' },
  { value: 'America/Mexico_City', label: 'Mexico City' },
  { value: 'America/Sao_Paulo', label: 'Brasília' },
  { value: 'Europe/London', label: 'UK & Ireland' },
  { value: 'Europe/Paris', label: 'Central Europe' },
  { value: 'Europe/Athens', label: 'Eastern Europe' },
  { value: 'Asia/Dubai', label: 'Gulf' },
  { value: 'Asia/Kolkata', label: 'India' },
  { value: 'Asia/Singapore', label: 'Singapore & China' },
  { value: 'Asia/Tokyo', label: 'Japan & Korea' },
  { value: 'Australia/Sydney', label: 'Sydney' },
  { value: 'Pacific/Auckland', label: 'New Zealand' },
  { value: 'UTC', label: 'UTC' },
]

/** Whether this is a named time zone we can do date maths in. Bare offsets like +05:00 are refused. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64 || !/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export const timeZoneCity = (zone: string) => zone.split('/').at(-1)!.replaceAll('_', ' ')

/** "GMT-5", "GMT+5:30"; plain "GMT" for UTC. */
export function timeZoneOffset(zone: string, at = new Date()) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value
  return name ? plainTime(name) : ''
}

/** How a zone is named in the app: "Eastern Time" for the familiar US ones, "Madrid time" for the rest. */
export function timeZoneLabel(zone: string) {
  return US_TIME_ZONES.find((t) => t.value === zone)?.label ?? (zone === 'UTC' ? 'UTC' : `${timeZoneCity(zone)} time`)
}

/** The same where guests choose from the short list: "UK & Ireland" for London. */
export const guestZoneLabel = (zone: string) => WORLD_ZONES.find((z) => z.value === zone)?.label ?? timeZoneLabel(zone)

/** Every zone this browser or server knows, grouped by region for a menu. */
export function timeZoneGroups(): { region: string; zones: string[] }[] {
  const groups = new Map<string, string[]>()
  for (const zone of Intl.supportedValuesOf('timeZone')) {
    const region = zone.includes('/') ? zone.split('/')[0].replace('America', 'Americas') : 'Other'
    groups.set(region, [...(groups.get(region) ?? []), zone])
  }
  const other = groups.get('Other') ?? []
  if (!other.includes('UTC')) groups.set('Other', [...other, 'UTC'])
  return [...groups].map(([region, zones]) => ({ region, zones: zones.sort((a, b) => timeZoneCity(a).localeCompare(timeZoneCity(b))) }))
}
