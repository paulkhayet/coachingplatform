import { CopyButton } from '@/components/copy-button'
import { Fold, Folds } from '@/components/ui/fold'

const Code = ({ children }: { children: React.ReactNode }) => <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap"><code>{children}</code></pre>

/**
 * Other ways to use an event type's link: the snippet that shows it on someone's own website (D-096), and filling in
 * the guest's details (D-107). `link` is its address, for the example.
 */
export function EmbedCode({ code, link }: { code: string; link: string }) {
  return (
    <Folds>
      <Fold title="Add it to your website">
        <p className="text-muted-foreground -mt-2 text-sm">Paste this where you want the calendar to appear. Most website builders have a block for it, called “Embed”, “Custom code” or “HTML”.</p>
        <Code>{code}</Code>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs">If you change this event type’s link, copy the code again.</p>
          <CopyButton text={code} label="Copy code" describe="Copy the code for your website" />
        </div>
      </Fold>
      <Fold title="Fill in the guest’s details">
        <p className="text-muted-foreground -mt-2 text-sm">If you already know who’s booking, add their name and email to the end of the link. It works in the code for your website too. They can still change both.</p>
        <Code>{link}?name=Ada&amp;email=ada@example.com</Code>
      </Fold>
    </Folds>
  )
}
