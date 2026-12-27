import { notFound } from 'next/navigation'
import { CLIENT_LINKS } from '@/lib/billing/plans'

/** None of these pages open while client links are hidden (D-139). */
export default function ClientLinksLayout({ children }: { children: React.ReactNode }) {
  if (!CLIENT_LINKS) notFound()
  return children
}
