import { z } from 'zod'

// People a guest brings along (D-101). They get the invitation and hear about changes by email, but only the
// guest who booked has the link to change anything. Pure, so it can be tested.

/** Enough for a small group, few enough that a booking is no way to write to strangers. */
export const MAX_OTHERS = 5

const email = z.email()

/** The addresses as typed, however they're separated. `known` are left out: they hear about the booking anyway. */
export function readOthers(typed: string, known: (string | null)[] = []): { emails: string[]; error?: string } {
  const skip = new Set(known.map((e) => e?.trim().toLowerCase()))
  const emails = [...new Set(typed.toLowerCase().split(/[\s,;]+/).filter(Boolean))].filter((e) => !skip.has(e))
  const wrong = emails.find((e) => !email.safeParse(e).success)
  if (wrong) return { emails: [], error: `“${wrong.slice(0, 60)}” isn’t a complete email address` }
  if (emails.length > MAX_OTHERS) return { emails: [], error: `You can add up to ${MAX_OTHERS} people` }
  return { emails }
}

/** The guest's name goes to people who may not know them, so it can't be used to send them a web address. */
export const hasWebAddress = (name: string) => /\w\.([a-z]{2,}|[A-Z]{2,})\b/.test(name)
