/** A message to the guest, sent with a change to their booking. */
export function NoteField(props: Pick<React.ComponentProps<'textarea'>, 'id' | 'defaultValue' | 'placeholder'>) {
  return (
    <textarea name="note" rows={3} maxLength={500} {...props}
      className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]" />
  )
}
