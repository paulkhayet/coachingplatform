/** "Tue, Jan 12", with the year when it's far enough off to wonder. */
export function dayText(at: Date, timeZone: string, now = new Date()) {
  const far = Math.abs(at.getTime() - now.getTime()) > 180 * 86_400_000
  return new Intl.DateTimeFormat('en-US', { timeZone, ...(far ? { month: 'short', day: 'numeric', year: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }) }).format(at)
}
