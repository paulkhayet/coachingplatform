'use client'

import { Card, CardContent } from '@/components/ui/card'
import { WentWrong, type Problem } from '@/components/went-wrong'

/** Inside the app's layout, so the menu is still there when a page or action fails. */
export default function AppError(problem: Problem) {
  return (
    <Card className="mx-auto mt-4 max-w-md py-10 md:mt-16">
      <CardContent><WentWrong {...problem}>What you’d already saved is safe. If it keeps happening, reload the page.</WentWrong></CardContent>
    </Card>
  )
}
