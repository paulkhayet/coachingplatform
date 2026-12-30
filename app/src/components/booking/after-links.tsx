import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AfterLink } from '@/lib/booking/after-booking'

/** The host's own links on a booking's confirmation (D-162). They open beside it, so guests keep their booking's details. */
export function AfterLinks({ links }: { links: AfterLink[] }) {
  if (!links.length) return null
  return (
    <ul className="grid gap-2" aria-label="From your host">
      {links.map((l) => (
        <li key={l.url + l.label}>
          <Button asChild variant="outline" className="h-auto min-h-10 w-full justify-between py-2 whitespace-normal"><a href={l.url} target="_blank" rel="noopener"><span className="min-w-0 break-words">{l.label}</span> <ExternalLink aria-hidden="true" /></a></Button>
        </li>
      ))}
    </ul>
  )
}
