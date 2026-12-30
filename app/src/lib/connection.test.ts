import { describe, expect, it } from 'vitest'
import { connectionProblem } from './connection'

describe('telling a dropped connection from a broken page (D-185)', () => {
  it('knows an answer that stopped partway, on its own or after the kind of error', () => {
    for (const message of ['network error', 'TypeError: network error', 'Error in input stream', 'Error: Connection closed.', 'The network connection was lost.']) expect(connectionProblem(message), message).toBe('cut')
  })

  it('knows when we couldn’t be reached at all', () => {
    for (const message of ['Failed to fetch', 'TypeError: Failed to fetch (www.schedulefa.st)', 'Load failed', 'NetworkError when attempting to fetch resource.']) expect(connectionProblem(message), message).toBe('unreachable')
  })

  it('leaves everything else as our problem', () => {
    for (const message of ['', 'TypeError: Cannot read properties of undefined (reading "id")', 'A network error page', 'Failed to fetch the booking', 'Rendered more hooks than during the previous render.']) expect(connectionProblem(message), message).toBeNull()
  })
})
