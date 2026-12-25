import { ChevronRight } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'

/** The snippet that shows this event type on someone's own website (D-096). */
/** `link` is the event type's address, for the example. */
export function EmbedCode({ code, link }: { code: string; link: string }) {
  return (
    <>
      <details className="group border-t pt-4">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" /> Add it to your website
        </summary>
        <div className="mt-3 grid gap-3">
          <p className="text-muted-foreground text-sm">Paste this where you want the calendar to appear. Most website builders have a block for it, called “Embed”, “Custom code” or “HTML”.</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs whitespace-pre-wrap break-all"><code>{code}</code></pre>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs">If you change this event type’s link, copy the code again.</p>
            <CopyButton text={code} label="Copy code" describe="Copy the code for your website" />
          </div>
        </div>
      </details>
      <details className="group border-t pt-4">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" /> Fill in the guest’s details
        </summary>
        <div className="mt-3 grid gap-3">
          <p className="text-muted-foreground text-sm">If you already know who’s booking, add their name and email to the end of the link. It works in the code for your website too. They can still change both.</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs whitespace-pre-wrap break-all"><code>{link}?name=Ada&amp;email=ada@example.com</code></pre>
        </div>
      </details>
    </>
  )
}
