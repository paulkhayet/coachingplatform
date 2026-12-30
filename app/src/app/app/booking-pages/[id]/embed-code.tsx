import { CopyButton } from '@/components/copy-button'
import { siteUrl } from '@/lib/env'
import { Fold, Folds } from '@/components/ui/fold'

const Code = ({ children }: { children: React.ReactNode }) => <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap"><code>{children}</code></pre>

/**
 * Other ways to use an event type's link, or a routing form's (D-165): the snippet that shows it on someone's own website (D-096), and filling in
 * the guest's details (D-107). `link` is its address, for the example.
 */
export function EmbedCode({ code, link, what = 'event type', people = [] }: { code: string; link: string; what?: string; /** Where guests can choose who they meet (D-150): each of their names, and what goes on the end of the link. */ people?: { query: string; name: string }[] }) {
  return (
    <Folds>
      {people.length > 0 && (
        <Fold title="A link for each person">
          <p className="text-muted-foreground -mt-2 text-sm">These open with that person chosen already. Guests can still change it.</p>
          <ul className="-my-1 divide-y">
            {people.map((p) => (
              <li key={p.query} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words">{p.name}</p>
                  <p className="text-muted-foreground text-xs break-all">{link}{p.query}</p>
                </div>
                <CopyButton icon text={`${siteUrl}${link.slice(link.indexOf('/'))}${p.query}`} describe={`Copy the link to book ${p.name}`} />
              </li>
            ))}
          </ul>
        </Fold>
      )}
      <Fold title="Add it to your website">
        <p className="text-muted-foreground -mt-2 text-sm">Paste this where you want it to appear. Most website builders have a block for it, called “Embed”, “Custom code” or “HTML”.</p>
        <Code>{code}</Code>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs">If you change this {what}’s link, copy the code again.</p>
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
