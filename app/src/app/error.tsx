'use client'

import { SiteCard, SitePage } from '@/components/site-frame'
import { WentWrong, type Problem } from '@/components/went-wrong'

/** Any page outside the app that fails, including guests' booking pages. */
export default function PageError(problem: Problem) {
  return (
    <SitePage className="max-w-sm">
      <SiteCard><WentWrong {...problem}>That’s our fault, not yours. If it keeps happening, wait a few minutes and try again.</WentWrong></SiteCard>
    </SitePage>
  )
}
