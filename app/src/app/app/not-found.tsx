import type { Metadata } from 'next'
import Link from 'next/link'
import { SearchX } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Page not found' }

/** Shown inside the app's layout (sidebar intact) when something was deleted or isn't theirs to see. */
export default function AppNotFound() {
  return (
    <Card className="mx-auto mt-4 max-w-md py-10 md:mt-16">
      <CardContent className="grid grid-cols-1 gap-6 text-sm">
        <StatusHeader icon={SearchX} title="We can’t find that page">It may have been deleted, or you may not have access to it from this account.</StatusHeader>
        <Button asChild className="justify-self-center"><Link href="/app">Go to Today</Link></Button>
      </CardContent>
    </Card>
  )
}
