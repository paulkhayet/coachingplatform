import { describe, expect, it } from 'vitest'
import { blocks, headingId, inline, plain } from './text'

describe('blocks', () => {
  it('reads each kind of line', () => {
    expect(blocks(`
Hello **there**.

## What’s next?
1. First
2. Second

- One
> Careful
![A list](event-types)
| Plan | Cost |
| Free | $0 |
`)).toEqual([
      { type: 'text', text: 'Hello **there**.' },
      { type: 'heading', level: 2, id: 'whats-next', text: 'What’s next?' },
      { type: 'steps', items: ['First', 'Second'] },
      { type: 'points', items: ['One'] },
      { type: 'note', text: 'Careful' },
      { type: 'picture', alt: 'A list', name: 'event-types' },
      { type: 'table', rows: [['Plan', 'Cost'], ['Free', '$0']] },
    ])
  })

  it('starts a new list after a blank line', () => {
    expect(blocks('- a\n- b\n\n- c')).toHaveLength(2)
  })
})

describe('inline', () => {
  it('finds screen words, links and code', () => {
    expect(inline('Open **Today**, read [this](/help/plans) or type `?name=Ada`.')).toEqual([
      { type: 'text', text: 'Open ' }, { type: 'screen', text: 'Today' }, { type: 'text', text: ', read ' },
      { type: 'link', text: 'this', href: '/help/plans' }, { type: 'text', text: ' or type ' },
      { type: 'code', text: '?name=Ada' }, { type: 'text', text: '.' },
    ])
  })
  it('gives just the words', () => expect(plain('Choose **Copy link** or [read on](/help/plans).')).toBe('Choose Copy link or read on.'))
  it('makes an address from a heading', () => expect(headingId('Why isn’t a time showing?')).toBe('why-isnt-a-time-showing'))
})
