import { describe, expect, it } from 'vitest'
import { asksFirst, cleanJar, googleAnalyticsId, measuredPage, metaPixelId, mustAsk, pixelUrl } from './measure'

describe('a host’s own Google Analytics and Meta Pixel (D-164)', () => {
  it('only takes IDs that are plainly theirs', () => {
    expect([' g-abc123def4 ', 'G-ABC123DEF4'].map(googleAnalyticsId)).toEqual(['G-ABC123DEF4', 'G-ABC123DEF4'])
    expect(['', 'GTM-ABC123', 'UA-12345-1', 'AW-123456789', 'G-ABC', "G-ABC123');alert(1)//", 'G-ABC123DEF4 G-ABC123DEF5'].map(googleAnalyticsId)).toEqual(Array(7).fill(null))
    expect([' 123456789012345 ', '12345', '123456789012345x', '<img>'].map(metaPixelId)).toEqual(['123456789012345', null, null, null])
  })

  it('asks first unless it’s somewhere people only have to be told', () => {
    expect([['US'], ['us'], ['CA', 'ON'], ['AU'], ['NZ']].map(([c, r]) => mustAsk(c, r))).toEqual(Array(5).fill(false))
    expect([['DE'], ['FR'], ['GB'], ['CH'], ['NO'], ['BR'], ['CA', 'QC'], ['CA', 'qc'], ['XX'], [''], [null]].map(([c, r]) => mustAsk(c, r))).toEqual(Array(11).fill(true))
    expect(asksFirst(new Headers())).toBe(true)
    expect(asksFirst(new Headers({ 'x-vercel-ip-country': 'US', 'x-vercel-ip-country-region': 'CA' }))).toBe(false)
  })

  it('never says who the guest is', () => {
    const page = measuredPage({
      origin: 'https://www.schedulefa.st', path: '/ada/intro/booked', title: 'Intro call',
      search: '?name=Gus%20Moss&email=gus%40example.com&with=ana&session_id=cs_live_1&utm_source=News&utm_campaign=gus%40example.com&utm_term=Gus%20Moss&fbclid=abc123&utm_medium=',
      referrer: 'https://mail.example.com/inbox/gus@example.com?token=secret',
    })
    expect(page).toEqual({ location: 'https://www.schedulefa.st/ada/intro/booked?utm_source=News&fbclid=abc123', title: 'Intro call', referrer: 'https://mail.example.com/' })
    const url = new URL(pixelUrl('123456789012345', 'booking_made', page))
    expect([url.origin + url.pathname, Object.fromEntries(url.searchParams)]).toEqual(['https://www.facebook.com/tr', { id: '123456789012345', ev: 'Schedule', dl: page.location, rl: page.referrer, noscript: '1', 'cd[content_name]': 'Intro call' }])
    expect(pixelUrl('123456789012345', 'page_view', page)).not.toContain('content_name')
    const own = (referrer: string) => measuredPage({ origin: 'https://www.schedulefa.st', path: '/ada', title: 'Ada', search: '', referrer }).referrer
    expect([own('https://www.schedulefa.st/ada?email=x'), own(''), own('about:blank'), own('android-app://com.google.android.gm')]).toEqual(['', '', '', ''])
  })

  it('only keeps what Google’s notes look like', () => {
    expect(cleanJar('_ga=GA1.1.111.222; _ga_ABC123=GS2.1.s1$o1$g0$t1$j60$l0$h0')).toBe('_ga=GA1.1.111.222; _ga_ABC123=GS2.1.s1$o1$g0$t1$j60$l0$h0')
    expect([cleanJar('<script>'), cleanJar({}), cleanJar('a'.repeat(3000))]).toEqual(['', '', ''])
  })
})
