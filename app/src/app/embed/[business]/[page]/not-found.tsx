import { CalendarX2 } from 'lucide-react'

/** Shown on someone's website when the event type has been turned off or taken down. */
export default function EmbedNotFound() {
  return (
    <main className="p-1">
      <div className="bg-card text-muted-foreground grid justify-items-center gap-3 rounded-xl border px-5 py-10 text-center text-sm">
        <CalendarX2 aria-hidden="true" className="size-6 opacity-70" />
        <h1 className="max-w-xs text-balance">Online booking isn’t available here right now.</h1>
      </div>
    </main>
  )
}
