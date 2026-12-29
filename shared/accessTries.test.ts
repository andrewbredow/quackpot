import { describe, expect, test } from 'vitest'
import { addressKey, judgeTry, waitMessage, type Tries } from './accessTries.ts'
import { MOST_WRONG_TRIES, TRIES_WINDOW_MS } from './config.ts'

/** Tries a number of wrong codes in a row, and returns what is remembered. */
function wrongTries(count: number, now = 0, saved: Tries | null = null): Tries | null {
  for (let i = 0; i < count; i++) saved = judgeTry(saved, false, now).tries
  return saved
}

describe('the limit on access codes', () => {
  test('a party with typos gets in: 20 phones, one typo each, and a few more', () => {
    let saved: Tries | null = null
    for (let phone = 0; phone < 20; phone++) {
      saved = wrongTries(phone < 9 ? 2 : 1, phone * 1000, saved)
      expect(judgeTry(saved, true, phone * 1000).isAllowed).toBe(true)
    }
  })

  test('right codes are never counted or saved', () => {
    expect(judgeTry(null, true, 0)).toMatchObject({ tries: null, hasChanged: false })
    const saved = wrongTries(3)
    expect(judgeTry(saved, true, 5)).toMatchObject({ tries: saved, hasChanged: false })
  })

  test('too many wrong ones, and even the right one is refused', () => {
    const saved = wrongTries(MOST_WRONG_TRIES)
    expect(judgeTry(wrongTries(MOST_WRONG_TRIES - 1), true, 0).isAllowed).toBe(true)
    expect(judgeTry(saved, false, 1000)).toMatchObject({ isAllowed: false, hasChanged: false, waitMs: TRIES_WINDOW_MS - 1000 })
    expect(judgeTry(saved, true, 1000).isAllowed).toBe(false)
  })

  test('trying on does not make the wait longer, and then it starts over', () => {
    const saved = wrongTries(MOST_WRONG_TRIES + 500)
    expect(judgeTry(saved, true, TRIES_WINDOW_MS - 1).isAllowed).toBe(false)
    expect(judgeTry(saved, true, TRIES_WINDOW_MS).isAllowed).toBe(true)
    expect(judgeTry(saved, false, TRIES_WINDOW_MS).tries).toEqual({ wrong: 1, startedAt: TRIES_WINDOW_MS })
  })

  test('the message counts whole minutes', () => {
    expect(waitMessage(TRIES_WINDOW_MS)).toContain('10 minutes')
    expect(waitMessage(61_000)).toContain('2 minutes')
    expect(waitMessage(500)).toContain('in 1 minute.')
  })
})

test('addresses are counted per home', () => {
  expect(addressKey('203.0.113.7')).toBe('203.0.113.7')
  const phones = ['2001:db8:12:34:aaaa:bbbb:cccc:dddd', '2001:DB8:12:34::1', '2001:0db8:0012:0034:1:2:3:4']
  expect(new Set(phones.map(addressKey))).toEqual(new Set(['2001:db8:12:34']))
  expect(addressKey('2001:db8:12:35::1')).not.toBe(addressKey('2001:db8:12:34::1'))
  expect(addressKey('::1')).toBe('0:0:0:0')
  expect(addressKey('2001:db8::')).toBe('2001:db8:0:0')
  expect(addressKey(null)).toBe('unknown')
})
