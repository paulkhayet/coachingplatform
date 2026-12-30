import type { NextConfig } from 'next'

// Sent with every page (D-084).
const everywhere = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Other sites see that someone came from us, never which page: manage links are secret.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

// Nobody can show our pages inside theirs, which is how people get tricked into clicking things.
const notInFrames = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  // For browsers that don't know frame-ancestors.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
]

// The one exception (D-096): /embed/<slug>/<page>, made for other people's websites. There's no frame-ancestors
// at all, because even "*" turns away the sandboxed frames that some website builders put embeds in.
const inFrames = [{ key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'" }]

// The sealed frame a host's Google Analytics runs in (D-164) sends its own, much stricter, rules. It's part of the page
// above too, so it can't refuse other sites' frames either. There's nothing in it to trick anyone into clicking.
const sealed = 'api/measure/?$'

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    { source: '/:path*', headers: everywhere },
    // Everything but the exception, so a new page is protected without anyone remembering to do it.
    { source: `/:path((?!embed/[^/]+/[^/]+/?$|${sealed}).*)`, headers: notInFrames },
    { source: '/embed/:business/:page', headers: inFrames },
  ],
}

export default nextConfig
