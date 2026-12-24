import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/brand'
import { SiteFooter } from '@/components/site-footer'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Page not found' }

/** Any address that leads nowhere. Mostly guests with a booking link that has been changed or taken down. */
export default function NotFound() {
  return (
    <main className="bg-muted/30 grid min-h-svh place-items-center p-6">
      <div className="grid w-full max-w-sm justify-items-center gap-6">
        <Link href="/" aria-label="schedulefa.st home"><Logo className="text-xl [&_svg]:size-7" /></Link>
        <Card className="w-full">
          <CardContent className="grid justify-items-center gap-3 py-4 text-center">
            <h1 className="text-xl font-semibold">We can’t find that page</h1>
            <p className="text-muted-foreground text-sm">The link may be mistyped, or the page may have been taken down. If someone sent it to you, ask them for a new one.</p>
            <Button asChild className="mt-2"><Link href="/">Go to the home page</Link></Button>
          </CardContent>
        </Card>
        <SiteFooter />
      </div>
    </main>
  )
}
