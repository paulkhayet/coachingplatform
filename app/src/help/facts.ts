import { FREE_FEE_PERCENT, PRO, TEAM } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'

// What guides say that's decided somewhere else, so it never has to be changed here.

export const price = { pro: formatCents(PRO.cents), first: formatCents(TEAM.first.cents), extra: formatCents(TEAM.extra.cents), fee: `${FREE_FEE_PERCENT}%` }

/** Whether everyone can connect Zoom, or only its reviewers (D-140). */
export const zoomOpen = process.env.ZOOM_OPEN === 'true'
/** Said wherever Zoom comes up, until they can. */
export const zoomNote = zoomOpen ? '' : 'Connecting Zoom isn’t open to everyone yet, because Zoom has to approve our app first. Until then, you can paste your own Zoom link.'

/** A table, for `body`. */
export const table = (head: string[], rows: string[][]) => [head, ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')
