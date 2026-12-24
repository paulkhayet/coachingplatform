/** What someone typed in the bookings search box, tidied: at most six words. */
export function searchWords(q: string | undefined) {
  return (q ?? '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 6)
}

/**
 * One word as an `or` filter for Supabase: it's somewhere in the guest's name or email. The word is only ever
 * text here: LIKE's special characters are escaped, then the quotes and backslashes that would end the value.
 */
export function guestFilter(word: string) {
  // Supabase turns * into % and can't be told not to, so a star matches any one character instead.
  const pattern = `%${word.replace(/[\\%_]/g, '\\$&').replaceAll('*', '_')}%`
  const value = `"${pattern.replace(/[\\"]/g, '\\$&')}"`
  return `guest_name.ilike.${value},guest_email.ilike.${value}`
}
