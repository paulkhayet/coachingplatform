import { BlockList, isIP, isIPv4 } from 'node:net'

// Which addresses we send webhooks to (D-175). Anyone on a paid plan can type one, so none may lead to this server, its
// neighbours or anything else that isn't on the open internet. Checked when it's typed, and again on every connection.

const notPublic = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) notPublic.addSubnet(net, bits, 'ipv4')
// Inside the part of IPv6 that's in use: Teredo and the like, examples, and 6to4, which can hide a private IPv4 address.
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) notPublic.addSubnet(net, bits, 'ipv6')
/** The only part of IPv6 that's given out to the public. Everything else is local, mapped or reserved. */
const publicV6 = new BlockList()
publicV6.addSubnet('2000::', 3, 'ipv6')

/** Whether an IP address is on the open internet. */
export function isPublicIp(ip: string) {
  if (!isIP(ip)) return false
  if (isIPv4(ip)) return !notPublic.check(ip, 'ipv4')
  return publicV6.check(ip, 'ipv6') && !notPublic.check(ip, 'ipv6')
}

/** Trying it out on this computer. Never on the live site, whatever it's set to. */
export const localAllowed = () => process.env.NODE_ENV !== 'production' && process.env.WEBHOOKS_ALLOW_LOCAL === '1'

/** What someone typed, tidied up, or what's wrong with it. */
export function readAddress(typed: string): { url: string } | { problem: string } {
  const text = typed.trim()
  if (!text) return { problem: 'Enter the address we should send to' }
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return { problem: 'Enter a full address, like https://example.com/bookings' }
  }
  if (text.length > 2000) return { problem: 'That address is too long' }
  const local = localAllowed() && ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return { problem: 'It has to start with https://' }
  if (url.username || url.password) return { problem: 'Leave the name and password out of the address' }
  if (local) return { url: url.href }
  if (url.port) return { problem: 'Leave the port out. We only send to the usual one for https.' }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  const inside = isIP(host) ? !isPublicIp(host) : !host.includes('.') || /\.(localhost|local|internal|intranet|lan|home|corp|test|invalid|onion|home\.arpa)$/.test(host)
  if (inside) return { problem: 'We can only send to an address on the open internet' }
  url.hash = ''
  return { url: url.href }
}
