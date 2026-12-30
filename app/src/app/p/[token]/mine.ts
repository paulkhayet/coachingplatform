import { cookies } from 'next/headers'

// Which answer to a poll this browser gave (D-170), so the person can see and change it without an account. It's only
// needed on the poll's own page, and holds nothing but an id nobody else is given.

const NAME = 'poll_answer'
const DAYS = 90

export const myVote = async () => (await cookies()).get(NAME)?.value
export const rememberVote = async (token: string, voteId: string) =>
  (await cookies()).set(NAME, voteId, { path: `/p/${token}`, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: DAYS * 86_400 })
