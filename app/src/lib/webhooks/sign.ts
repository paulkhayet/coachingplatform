import { createHmac, randomBytes } from 'node:crypto'

// Signed the way standardwebhooks.com describes, so people can check it with code that already exists (D-175).

export const newSecret = () => `whsec_${randomBytes(32).toString('base64')}`

export function signature(secret: string, id: string, seconds: number, body: string) {
  return `v1,${createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${seconds}.${body}`).digest('base64')}`
}
