import Link from 'next/link'
import { HELP_PATH } from '@/lib/settings-paths'

/**
 * To the guide about what's on the screen (D-187). It opens in a new tab, like Documentation in the menu, so nobody loses what they
 * were doing. The guide's name isn't checked here, because that would bring every guide along. A test does (guides.test.ts).
 */
export function HelpLink({ guide }: { guide: string }) {
  return (
    <Link href={`${HELP_PATH}/${guide}`} target="_blank" prefetch={false} className="hover:text-foreground decoration-border hover:decoration-foreground whitespace-nowrap underline underline-offset-4">
      How this works<span className="sr-only"> (opens in a new tab)</span>
    </Link>
  )
}
