'use client'

import { WentWrong, type Problem } from '@/components/went-wrong'

/** On someone's website, so just the message, in a box like the one the times are in. */
export default function EmbedError(problem: Problem) {
  return (
    <main className="p-1">
      <div className="bg-card rounded-xl border px-5 py-10"><WentWrong {...problem}>Open times can’t be shown right now.</WentWrong></div>
    </main>
  )
}
