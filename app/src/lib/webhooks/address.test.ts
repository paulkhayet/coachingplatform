import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPublicIp, readAddress } from './address'
import { newSecret, signature } from './sign'

describe('webhook addresses (D-175)', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('knows which numbers are on the open internet', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.255.255', '192.167.1.1', '2606:4700:4700::1111', '2a00:1450:4001::200e']) expect(isPublicIp(ip), ip).toBe(true)
    for (const ip of [
      '0.0.0.0', '10.0.0.1', '100.64.0.1', '127.0.0.1', '127.255.255.254', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '192.0.2.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
      '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '::ffff:a9fe:a9fe', '64:ff9b::7f00:1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fec0::1', 'ff02::1', '2002:7f00:1::', '2001:db8::1', '2001::1', 'nonsense', '',
    ]) expect(isPublicIp(ip), ip).toBe(false)
  })

  it('takes a normal https address', () => {
    expect(readAddress(' https://hooks.example.com/a/b?c=1#d ')).toEqual({ url: 'https://hooks.example.com/a/b?c=1' })
    expect(readAddress('https://example.com:443/x')).toEqual({ url: 'https://example.com/x' })
    expect(readAddress('https://8.8.8.8/x')).toEqual({ url: 'https://8.8.8.8/x' })
  })

  it('refuses everything that isn’t on the open internet, however it’s written', () => {
    for (const typed of [
      'https://localhost/', 'https://127.0.0.1/', 'https://127.1/', 'https://2130706433/', 'https://0x7f000001/', 'https://0177.0.0.1/', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/', 'https://[::ffff:10.0.0.1]/', 'https://[fd00:ec2::254]/',
      'https://printer/', 'https://db.internal/', 'https://nas.local/', 'https://nas.local./', 'https://a.localhost/', 'https://10.0.0.8/', 'https://１２７.0.0.1/',
    ]) expect(readAddress(typed), typed).toHaveProperty('problem')
    for (const [typed, problem] of [
      ['', 'Enter the address'], ['example.com', 'full address'], ['http://example.com', 'https://'], ['ftp://example.com', 'https://'], ['javascript:alert(1)', 'https://'], ['https://me:pw@example.com', 'name and password'], ['https://example.com:8443/', 'port'],
      [`https://example.com/${'a'.repeat(2000)}`, 'too long'],
    ]) expect(readAddress(typed), typed).toEqual({ problem: expect.stringContaining(problem) })
  })

  it('only reaches this computer while trying it out', () => {
    vi.stubEnv('WEBHOOKS_ALLOW_LOCAL', '1')
    expect(readAddress('http://localhost:3300/x')).toEqual({ url: 'http://localhost:3300/x' })
    expect(readAddress('http://192.168.1.1/')).toHaveProperty('problem')
    vi.stubEnv('NODE_ENV', 'production')
    expect(readAddress('http://localhost:3300/x')).toHaveProperty('problem')
  })

  it('signs the way the standard says', () => {
    // The standard's own published example. In two parts, so nothing mistakes it for a real secret.
    expect(signature(`whsec_${'MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'}`, 'msg_p5jXN8AQM9LWM0D4loKWxJek', 1614265330, '{"test": 2432232314}')).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=')
    const secret = newSecret()
    expect(Buffer.from(secret.slice(6), 'base64')).toHaveLength(32)
    expect(signature(secret, 'a', 1, '{}')).toBe(`v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update('a.1.{}').digest('base64')}`)
  })
})
