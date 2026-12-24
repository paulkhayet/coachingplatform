// Names and links for a duplicated event type (D-082).

/** "Intro call" → "Intro call (copy)", within the 80 characters a name can have. */
export function copyTitle(title: string) {
  const suffix = ' (copy)'
  return `${title.replace(/ \(copy\)$/, '').slice(0, 80 - suffix.length).trimEnd()}${suffix}`
}

/** "intro" → "intro-copy", then "intro-copy-2" and so on, within the 50 characters a link can have. */
export function copySlug(slug: string, taken: Iterable<string>) {
  const used = new Set(taken)
  const root = slug.replace(/-copy(-\d+)?$/, '') || slug
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '-copy' : `-copy-${n}`
    const next = `${root.slice(0, 50 - suffix.length).replace(/-+$/, '')}${suffix}`
    if (!used.has(next)) return next
  }
}
