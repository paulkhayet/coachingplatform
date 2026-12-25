import { Textarea } from '@/components/ui/textarea'

/** A message to the guest, sent with a change to their booking. */
export function NoteField(props: Pick<React.ComponentProps<'textarea'>, 'id' | 'defaultValue' | 'placeholder'>) {
  return <Textarea name="note" rows={3} maxLength={500} {...props} />
}
