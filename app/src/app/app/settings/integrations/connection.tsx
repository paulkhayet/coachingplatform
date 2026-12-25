import { Check } from 'lucide-react'
import { StatusBadge, type Tone } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Something schedulefa.st can work with: what it is, whether it's on, and what you can do about it. */
export function Connection({ id, icon: Icon, name, status, description, children }: {
  id?: string
  icon: React.ComponentType<{ className?: string }>
  name: string
  status?: { tone: Tone; text: string } | null
  description: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Card id={id} className="scroll-mt-20 md:scroll-mt-8">
      <CardHeader className="grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3.5">
        <span aria-hidden="true" className="bg-accent text-primary grid size-10 place-items-center rounded-lg"><Icon className="size-5" /></span>
        <div className="grid gap-1">
          <CardTitle className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{name}{status && <StatusBadge tone={status.tone}>{status.text}</StatusBadge>}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      {children && <CardContent className="grid grid-cols-1 gap-5 sm:pl-[4.75rem]">{children}</CardContent>}
    </Card>
  )
}

/** What connecting it means. */
export function Facts({ children }: { children: React.ReactNode[] }) {
  return (
    <ul className="grid gap-2 text-sm">
      {children.map((fact, i) => <li key={i} className="flex gap-2.5"><Check className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="text-muted-foreground min-w-0">{fact}</span></li>)}
    </ul>
  )
}
