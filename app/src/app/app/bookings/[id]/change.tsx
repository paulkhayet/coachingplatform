/** One thing you can do to a booking: what it is, what happens, and its button. */
export function Change({ title, action, children }: { title: string; action: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5 text-sm">
        <h2 className="font-medium">{title}</h2>
        <p className="text-muted-foreground text-pretty">{children}</p>
      </div>
      {action}
    </div>
  )
}
