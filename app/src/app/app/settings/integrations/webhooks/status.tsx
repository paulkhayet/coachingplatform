import { StatusBadge } from '@/components/ui/badge'
import type { Webhook } from '@/lib/webhooks/server'

export function WebhookStatus({ hook }: { hook: Pick<Webhook, 'offAt' | 'offReason' | 'failingSince'> }) {
  if (hook.offAt) return <StatusBadge tone={hook.offReason === 'asked' ? 'neutral' : 'danger'}>{hook.offReason === 'asked' ? 'Off' : 'Stopped'}</StatusBadge>
  return hook.failingSince ? <StatusBadge tone="warning">Not answering</StatusBadge> : <StatusBadge tone="success">On</StatusBadge>
}
