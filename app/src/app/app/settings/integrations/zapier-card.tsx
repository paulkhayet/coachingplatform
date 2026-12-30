import Link from 'next/link'
import { Workflow } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Button } from '@/components/ui/button'
import { keysFor } from '@/lib/api/keys'
import { PLAN_PATH } from '@/lib/settings-paths'
import { Connection, Facts } from './connection'
import { DeleteKey, NewKey } from './zapier-key'

/** Connecting Zapier (D-176): it asks for a key, and this is where to get one. `upgradeTo` is the plan that has it. */
export async function ZapierCard({ businessId, timezone, upgradeTo }: { businessId: string; timezone: string; upgradeTo?: string }) {
  const keys = await keysFor(businessId)
  const zaps = keys.reduce((n, k) => n + k.zaps, 0)
  const day = new Intl.DateTimeFormat('en-US', { timeZone: timezone, month: 'short', day: 'numeric' })
  const site = process.env.ZAPIER_URL
  return (
    <Connection id="zapier" icon={Workflow} name="Zapier" description="Let your other apps know when something is booked, moved or cancelled, without any code."
      status={zaps ? { tone: 'success', text: `${zaps} ${zaps === 1 ? 'Zap' : 'Zaps'} on` } : null}>
      {!keys.length && <Facts>{[
        'Add guests to a spreadsheet, a mailing list or a customer list, or post in your team’s chat.',
        'Zapier gets what’s in each booking: your guest’s name, contact details, answers and the time.',
        'Get a key here, then paste it into Zapier when it asks for one.',
      ]}</Facts>}
      {keys.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 pr-2 pl-4">
              <div className="grid min-w-0 gap-0.5">
                <p className="text-sm font-medium">Key ending in <span className="font-mono text-[0.8125rem]">{k.ending}</span></p>
                <Dots>{[`Made by ${k.by ?? 'someone'}, ${day.format(k.createdAt)}`, k.lastUsedAt ? `Last used ${day.format(k.lastUsedAt)}` : 'Not used yet', k.zaps > 0 && `${k.zaps} ${k.zaps === 1 ? 'Zap' : 'Zaps'} on`]}</Dots>
              </div>
              <DeleteKey id={k.id} ending={k.ending} zaps={k.zaps} />
            </li>
          ))}
        </ul>
      )}
      {upgradeTo && <p className="text-sm">Zapier is part of {upgradeTo}.</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {upgradeTo ? <Button asChild variant="outline"><Link href={PLAN_PATH}>See {upgradeTo}</Link></Button> : <NewKey first={!keys.length} />}
        {site && <a href={site} target="_blank" rel="noreferrer" className="text-primary text-sm hover:underline">Open Zapier</a>}
      </div>
    </Connection>
  )
}
