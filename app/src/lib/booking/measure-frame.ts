import 'server-only'
import { createHash } from 'node:crypto'

// The sealed frame Google Analytics runs in (D-164). The browser gives it an origin of its own, so it can't see the page
// around it, our cookies or anything a guest types. It waits to be told what to count.
//
// Google's script won't start without cookies and an origin, so it gets stand-ins that live as long as the frame. What it
// wrote in them goes back to the page, which keeps it for that host only, so someone who comes back is the same visitor.

const SCRIPT = `
(() => {
  const jar = new Map()
  const put = (text) => { for (const pair of String(text).split('; ')) { const i = pair.indexOf('='); if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1)) } }
  const read = () => [...jar].map((pair) => pair.join('=')).join('; ')
  const standIn = (target, name, what) => Object.defineProperty(target, name, { configurable: true, ...what })
  standIn(document, 'cookie', { get: read, set: (text) => {
    const [pair, ...rest] = String(text).split(';')
    const name = pair.split('=')[0].trim()
    if (rest.some((r) => /^\\s*(max-age=(0|-\\d+)\\s*$|expires=.*\\b19[67]\\d\\b)/i.test(r))) jar.delete(name)
    else put(pair.trim())
  } })
  const memory = () => {
    const kept = new Map()
    return { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => { kept.set(String(k), String(v)) }, removeItem: (k) => { kept.delete(String(k)) }, clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size } }
  }
  standIn(window, 'localStorage', { value: memory() })
  standIn(window, 'sessionStorage', { value: memory() })
  standIn(window, 'origin', { value: location.origin })

  const send = parent.postMessage.bind(parent)
  window.dataLayer = []
  function gtag() { window.dataLayer.push(arguments) }
  let id, told
  const report = () => { const now = read(); if (now !== told) { told = now; send({ measured: now }, '*') } }
  addEventListener('message', (event) => {
    if (event.source !== parent || !event.data) return
    const { start, jar: kept, count, page } = event.data
    if (!id && /^G-[A-Z0-9]{6,16}$/.test(start)) {
      id = start
      if (typeof kept === 'string') put(kept)
      gtag('js', new Date())
      gtag('config', id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, cookie_flags: 'secure' })
      const script = document.createElement('script')
      script.async = true
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
      document.head.append(script)
      setInterval(report, 1000)
    }
    if (id && page && ['page_view', 'booking_made', 'booking_requested'].includes(count)) {
      gtag('event', count, { page_location: page.location, page_title: page.title, page_referrer: page.referrer, send_to: id })
      setTimeout(report, 300)
    }
  })
  send({ ready: true }, '*')
})()
`

export const MEASURE_FRAME = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Visit count</title><script>${SCRIPT}</script></head><body></body></html>`

/** Google's script and nothing else, and it can only talk to Google Analytics. `sandbox` seals the frame even when it's opened by itself. */
export const MEASURE_POLICY = [
  "default-src 'none'",
  `script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}' https://www.googletagmanager.com`,
  'connect-src https://*.google-analytics.com https://*.analytics.google.com https://analytics.google.com https://www.googletagmanager.com',
  'img-src https://*.google-analytics.com https://www.googletagmanager.com',
  "base-uri 'none'",
  "form-action 'none'",
  'sandbox allow-scripts',
].join('; ')
