'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Copies `text` and confirms for a moment. */
export function CopyButton({ text, label = 'Copy link', describe, icon = false }: { text: string; label?: string; /** Read out instead of the text itself, when that's long. */ describe?: string; /** Just the icon, for lists. */ icon?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked: the link is still visible to copy by hand */
    }
  }
  if (icon) {
    return (
      <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={copy} title={copied ? 'Copied' : label} aria-label={copied ? 'Copied' : (describe ?? `${label}: ${text}`)}>
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    )
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={describe ?? `${label}: ${text}`}>
      {copied ? <Check /> : <Copy />} {copied ? 'Copied' : label}
    </Button>
  )
}
