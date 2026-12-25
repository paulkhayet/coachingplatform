import { Button } from '@/components/ui/button'

/** The time that's been picked, with a way back to the calendar. */
export function ChosenTime({ title, onChange, children }: { title: string; onChange: () => void; children?: React.ReactNode }) {
  return (
    <div className="bg-muted/50 flex items-center justify-between gap-3 rounded-lg border py-3 pr-2 pl-4 text-sm">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
      <Button type="button" variant="ghost" size="sm" aria-label="Pick a different time" onClick={onChange}>Change</Button>
    </div>
  )
}
