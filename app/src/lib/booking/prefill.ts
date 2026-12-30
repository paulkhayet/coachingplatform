import { z } from 'zod'

// A booking link can carry the guest's details, like ?name=Ada&email=ada@example.com (D-107), so someone with a
// mailing list or a sign-up form can save them typing. It only fills in the form: the guest can change it, and
// nothing happens until they press the button. Anyone can write such a link, so what's in it is only ever a suggestion.

type Query = Record<string, string | string[] | undefined>

export interface Prefill {
  name: string
  email: string
}

export const only = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? ''

/** The guest's details from a link's query. Anything the form wouldn't take is left blank. */
export function prefillFrom(query: Query): Prefill {
  const name = only(query.name).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()
  // In an address, a plus that wasn't encoded arrives as a space: ada+work@example.com.
  const email = only(query.email).trim().replace(/ /g, '+')
  return { name: name.length <= 120 ? name : '', email: z.email().max(254).safeParse(email).success ? email : '' }
}

/** The same details for the next link, or nothing. `person` is who they want to meet (D-150). */
export function prefillQuery({ name, email }: Prefill, person?: string) {
  const params = new URLSearchParams({ ...(person && { with: person }), ...(name && { name }), ...(email && { email }) })
  return params.size ? `?${params}` : ''
}
