/** A phone number that starts a call when it's pressed. */
export function PhoneLink({ number }: { number: string }) {
  // "+1 (555) 010-0199 ext. 12" dials +15550100199, then 12.
  const [main, extension] = number.split(/x|ext\.?/i).map((part) => part.replace(/[^\d+]/g, ''))
  return <a href={`tel:${main}${extension ? `,${extension}` : ''}`} className="text-primary hover:underline">{number}</a>
}
