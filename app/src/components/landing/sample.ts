import { zonedTime } from '@/lib/zoned-time'

// The made-up people and calendar in the home page's pictures and its booking demo.

export const HOST = 'Alex Morgan'
export const LINK = 'schedulefa.st/alex-morgan'

export interface Example {
  /** What they do, as in "I'm a …". */
  who: string
  host: string
  slug: string
  title: string
  minutes: number
  place: 'google_meet' | 'in_person'
  priceCents?: number
  about: string
  question: string
}

/** Whose booking page the demo can be (D-183). The first is also who the pictures further down are of. Free allows everything in them. */
export const EXAMPLES: Example[] = [
  { who: 'Consultant', host: HOST, slug: 'alex-morgan/intro-call', title: 'Intro call', minutes: 30, place: 'google_meet', about: 'A free call to talk through your project and see if I can help.', question: 'What are you working on?' },
  { who: 'Coach', host: 'Nina Brooks', slug: 'nina-brooks/coaching', title: 'Coaching session', minutes: 60, place: 'google_meet', priceCents: 9000, about: 'An hour for whatever you’re working toward, one to one.', question: 'What would you like to focus on?' },
  { who: 'Tutor', host: 'Daniel Reyes', slug: 'daniel-reyes/math', title: 'Math lesson', minutes: 45, place: 'google_meet', priceCents: 4000, about: 'For high school and college. Bring whatever you’re stuck on.', question: 'What are you studying right now?' },
  { who: 'Trainer', host: 'Tess Lindqvist', slug: 'tess-lindqvist/training', title: 'Training session', minutes: 60, place: 'in_person', priceCents: 6500, about: 'One to one at the gym, at whatever level you’re at.', question: 'What are you training for?' },
]

/** A month, counting from the one after `now`, so the sample dates never look old. */
export function sampleMonth(now = new Date(), later = 0) {
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1 + later, 1))
  const [year, month, blanks] = [first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDay()]
  const format = (day: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(Date.UTC(year, month, day))
  /** `tuesday` is the second one, the day everyone is meeting. */
  return { year, month, blanks, length: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), tuesday: 8 + ((9 - blanks) % 7), format }
}

const at = (...times: number[]) => times.map((t) => t * 60)
const patterns = [at(9, 9.5, 10.5, 11, 13, 13.5), at(9.5, 10, 11.5, 14, 14.5), at(9, 10, 10.5, 13, 15, 15.5)]

/** The month's open times, for a host in `zone`: weekdays, less a few that are already full. */
export function sampleStarts({ year, month, blanks, length, tuesday }: ReturnType<typeof sampleMonth>, zone: string) {
  const open = (day: number) => day === tuesday || (![0, 6].includes((blanks + day - 1) % 7) && day % 9 !== 4)
  return Array.from({ length }, (_, i) => i + 1).filter(open)
    .flatMap((day) => patterns[Math.abs(day - tuesday) % patterns.length].map((minute) => zonedTime(year, month + 1, day, minute, zone)))
}
