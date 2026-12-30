import { Fragment } from 'react'
import Link from 'next/link'
import { Info } from 'lucide-react'
import { HELP_PATH, findGuide } from '@/help/guides'
import { blocks, inline } from '@/help/text'
import pictures from '@/help/pictures.json'
import { cn } from '@/lib/utils'

/** A line of a guide: names on the screen in bold, links and code. */
function Words({ children }: { children: string }) {
  return inline(children).map((part, i) => {
    if (part.type === 'screen') return <strong key={i} className="font-semibold">{part.text}</strong>
    if (part.type === 'code') return <code key={i} className="bg-muted rounded px-1 py-0.5 text-[0.875em] break-words">{part.text}</code>
    // A guide that isn't there is only its words. A test finds those (guides.test.ts).
    if (part.type === 'link' && part.href.startsWith(`${HELP_PATH}/`) && !findGuide(part.href.slice(HELP_PATH.length + 1).split('#')[0])) return <Fragment key={i}>{part.text}</Fragment>
    if (part.type === 'link') return part.href.startsWith('http') ? <a key={i} href={part.href} target="_blank" rel="noreferrer">{part.text}</a> : <Link key={i} href={part.href}>{part.text}</Link>
    return <Fragment key={i}>{part.text}</Fragment>
  })
}

/** A screenshot, in light or dark like the page (scripts/help-pictures.mjs takes them). */
export function Picture({ name, alt }: { name: string; alt: string }) {
  const size = (pictures as Record<string, { width: number; height: number }>)[name]
  if (!size) return null
  const shared = { width: size.width, height: size.height, alt, loading: 'lazy' as const, decoding: 'async' as const }
  return (
    <figure className="bg-muted/40 my-6 grid place-items-center overflow-hidden rounded-xl border p-3 sm:p-5">
      {/* eslint-disable @next/next/no-img-element -- already the right size and format */}
      <img {...shared} src={`/help/${name}.webp`} className="h-auto max-w-full rounded-lg shadow-sm dark:hidden" />
      <img {...shared} src={`/help/${name}-dark.webp`} className="hidden h-auto max-w-full rounded-lg shadow-sm dark:block" />
      {/* eslint-enable @next/next/no-img-element */}
    </figure>
  )
}

/** A guide's own words (text.ts). */
export function Body({ text }: { text: string }) {
  return blocks(text).map((b, i) => {
    if (b.type === 'heading') return b.level === 2 ? <h2 key={i} id={b.id} className="scroll-mt-6">{b.text}</h2> : <h3 key={i} id={b.id} className="scroll-mt-6">{b.text}</h3>
    if (b.type === 'text') return <p key={i}><Words>{b.text}</Words></p>
    if (b.type === 'steps') return <ol key={i} className="marker:text-primary marker:font-semibold [&_li]:mt-2.5 [&_li]:pl-1.5">{b.items.map((item, n) => <li key={n}><Words>{item}</Words></li>)}</ol>
    if (b.type === 'points') return <ul key={i} className="[&_li]:mt-1.5">{b.items.map((item, n) => <li key={n}><Words>{item}</Words></li>)}</ul>
    if (b.type === 'picture') return <Picture key={i} name={b.name} alt={b.alt} />
    if (b.type === 'note') return <div key={i} className="bg-accent/60 mt-5 flex gap-3 rounded-lg px-4 py-3 text-[0.9375rem]"><Info aria-hidden="true" className="text-primary mt-1 size-4 shrink-0" /><p className="mt-0! min-w-0"><Words>{b.text}</Words></p></div>
    if (b.type === 'table') {
      const [head, ...rows] = b.rows
      // Four columns only fit on a phone if they're a little smaller.
      const wide = head.length > 3
      return (
        // Wider than a phone, it scrolls by itself, with the keyboard too.
        <div key={i} tabIndex={0} role="region" aria-label={`Table: ${head.filter(Boolean).join(', ')}`} className="focus-ring mt-4 overflow-x-auto rounded-lg border">
          <table className={cn('w-full border-collapse text-left text-sm', wide ? 'max-sm:text-xs' : 'max-sm:text-[0.8125rem]')}>
            <thead className="bg-muted/50"><tr>{head.map((cell, n) => <th key={n} scope="col" className={cn('px-3.5 py-2.5 font-medium', wide ? 'max-sm:px-2' : 'max-sm:px-2.5')}><Words>{cell}</Words></th>)}</tr></thead>
            <tbody>{rows.map((row, r) => <tr key={r} className="border-t">{row.map((cell, n) => n === 0
              ? <th key={n} scope="row" className={cn('px-3.5 py-2.5 align-top font-medium sm:min-w-32', wide ? 'max-sm:px-2' : 'max-sm:px-2.5')}><Words>{cell}</Words></th>
              : <td key={n} className={cn('text-muted-foreground px-3.5 py-2.5 align-top sm:min-w-28', wide ? 'max-sm:px-2' : 'max-sm:px-2.5')}><Words>{cell}</Words></td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    }
    return null
  })
}
