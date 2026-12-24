// Public booking links (D-077): schedulefa.st/<slug> and schedulefa.st/<slug>/<page>. The older
// /b/<slug> addresses keep working.

/**
 * Slugs nobody can take, because they're (or may become) pages of schedulefa.st itself, or because a
 * booking page there could pass for one of ours. The database refuses them too: keep this list in step
 * with private.reserved_slugs, which a database test checks. Slugs shorter than three letters aren't
 * allowed at all, so /b and /m need no entry.
 */
export const RESERVED_SLUGS = [
  'about', 'abuse', 'account', 'accounts', 'admin', 'administrator', 'affiliate', 'affiliates', 'api', 'app', 'apps', 'assets', 'auth',
  'availability', 'billing', 'blog', 'book', 'booking', 'bookings', 'brand', 'business', 'calendar', 'calendly', 'careers', 'changelog',
  'check-email', 'checkout', 'compare', 'contact', 'contact-us', 'cookies', 'dashboard', 'demo', 'developers', 'docs', 'download',
  'embed', 'event', 'events', 'explore', 'family', 'faq', 'favicon', 'features', 'feedback', 'fonts', 'forgot-password', 'free', 'google',
  'help', 'home', 'images', 'index', 'integrations', 'invite', 'invites', 'join', 'legal', 'licence', 'license', 'lifetime', 'login',
  'logout', 'mail', 'meet', 'meeting', 'meetings', 'new', 'news', 'null', 'official', 'onboarding', 'partners', 'pay', 'payment', 'payments',
  'press', 'pricing', 'privacy', 'pro', 'product', 'profile', 'public', 'refer', 'referral', 'refund', 'refunds', 'register',
  'reset-password', 'robots', 'root', 'sales', 'schedule', 'schedulefa-st', 'schedulefast', 'search', 'security', 'settings', 'share',
  'sign-in', 'sign-out', 'sign-up', 'signin', 'signout', 'signup', 'sitemap', 'staff', 'static', 'status', 'stripe', 'subscription',
  'support', 'system', 'team', 'teams', 'templates', 'terms', 'test', 'undefined', 'upgrade', 'user', 'users', 'verify', 'webhook',
  'webhooks', 'welcome', 'widget', 'www', 'zoom',
] as const

const reserved = new Set<string>(RESERVED_SLUGS)
export const isReservedSlug = (slug: string) => reserved.has(slug.trim().toLowerCase())

/** The path of someone's booking link, or of one page on it. A slug from before D-077 that's now reserved keeps /b/. */
export function bookingPath(slug: string, page?: string) {
  const root = isReservedSlug(slug) ? `/b/${slug}` : `/${slug}`
  return page ? `${root}/${page}` : root
}

/** The code that shows an event type on someone's own website (D-096). Next to its path, so both change together. */
export function embedCode(siteUrl: string, slug: string, page: string, title: string) {
  const safe = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<iframe src="${siteUrl}/embed/${slug}/${page}" title="${safe}" loading="lazy" style="width:100%;height:700px;border:0"></iframe>`
}
