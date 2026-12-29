import { describe, expect, test } from 'vitest'
import { KEPT_FREE_FOR_ANSWERS, MESSAGE_BURST, MESSAGES_PER_MINUTE, MOST_IGNORED_BEFORE_JOINING, MOST_IGNORED_MESSAGES } from './config.ts'
import { judgeMessage, type Allowance, type MessageKind, type MessageVerdict } from './messageLimit.ts'

/** One connection, sending whatever a test wants. */
function connection(hasJoined = true) {
  let allowance: Allowance | null = null
  return (kind: MessageKind, now: number): MessageVerdict => {
    // Through JSON and back, like when the room has slept in between.
    const result = judgeMessage(JSON.parse(JSON.stringify(allowance)), kind, hasJoined, now)
    allowance = result.allowance
    return result.verdict
  }
}

const repeat = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index))
const countOk = (verdicts: MessageVerdict[]) => verdicts.filter((verdict) => verdict === 'ok').length

describe('the limit on messages', () => {
  test('a burst, and then a steady number per minute', () => {
    const send = connection()
    expect(countOk(repeat(200, () => send('other', 0)))).toBe(MESSAGE_BURST)
    expect(countOk(repeat(200, () => send('other', 60_000)))).toBe(Math.min(MESSAGE_BURST, MESSAGES_PER_MINUTE))
    // One every half second for a minute: half of them get through.
    const steady = connection()
    repeat(MESSAGE_BURST, () => steady('other', 0))
    expect(countOk(repeat(120, (index) => steady('other', (index + 1) * 500)))).toBe(MESSAGES_PER_MINUTE)
  })

  test('a long silence, asleep or not, never saves up more than one burst', () => {
    const send = connection()
    send('other', 0)
    expect(countOk(repeat(200, () => send('other', 24 * 60 * 60_000)))).toBe(MESSAGE_BURST)
  })

  test('hammering the heckle buttons for a whole question leaves room to answer and bet', () => {
    const send = connection()
    // Ten taps a second, for the longest question there is.
    const heckles = repeat(930, (index) => send('heckle', index * 100))
    expect(heckles).not.toContain('hangUp')
    expect(countOk(heckles.slice(0, 1))).toBe(1)
    expect(countOk(repeat(KEPT_FREE_FOR_ANSWERS, () => send('other', 93_000)))).toBe(KEPT_FREE_FOR_ANSWERS)
  })

  test('a flood gets the phone hung up on', () => {
    const send = connection()
    const verdicts = repeat(MESSAGE_BURST + MOST_IGNORED_MESSAGES + 1, () => send('other', 0))
    expect(verdicts.indexOf('hangUp')).toBe(MESSAGE_BURST + MOST_IGNORED_MESSAGES)
  })

  test('before joining, only joining works', () => {
    const send = connection(false)
    expect([send('other', 0), send('heckle', 0), send('join', 0)]).toEqual(['ignore', 'ignore', 'ok'])
    const verdicts = repeat(MOST_IGNORED_BEFORE_JOINING, () => send('other', 0))
    expect(verdicts).toContain('hangUp')
    expect(verdicts).not.toContain('ok')
  })

  test('a clock that jumps back does no harm', () => {
    const send = connection()
    send('other', 5000)
    expect(send('other', 0)).toBe('ok')
  })
})
