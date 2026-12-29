import { describe, expect, test } from 'vitest'
import { MAX_NEW_ROOMS, MAX_OPEN_ROOMS, NEW_ROOMS_WINDOW_MS } from './config.ts'
import { closeRooms, judgeNewRoom, refusalMessage, type RoomCounts } from './roomLimits.ts'

/** Opens rooms called R0, R1 and so on, each from the address that `from` gives. */
function openRooms(count: number, from: (index: number) => string, now = 0): RoomCounts {
  let counts: RoomCounts = { open: {}, made: {} }
  for (let index = 0; index < count; index++) {
    const result = judgeNewRoom(counts, `R${index}`, from(index), now)
    expect(result.verdict).toBe('ok')
    counts = result.counts
  }
  return counts
}

describe('the limits on rooms', () => {
  test('only so many are open at once, and one closing makes space', () => {
    const counts = openRooms(MAX_OPEN_ROOMS, (index) => `home ${index}`)
    expect(judgeNewRoom(counts, 'NEW', 'another home', 1).verdict).toBe('tooManyOpen')
    expect(judgeNewRoom(closeRooms(counts, ['R3'], 1), 'NEW', 'another home', 1).verdict).toBe('ok')
  })

  test('one address can only make so many an hour, also if they close', () => {
    let counts: RoomCounts | null = null
    for (let index = 0; index < MAX_NEW_ROOMS; index++) {
      counts = closeRooms(judgeNewRoom(counts, `R${index}`, 'home', index * 1000).counts, [`R${index}`], index * 1000)
    }
    const refused = judgeNewRoom(counts, 'NEW', 'home', 60_000)
    expect(refused).toMatchObject({ verdict: 'tooManyFromYou', waitMs: NEW_ROOMS_WINDOW_MS - 60_000 })
    expect(judgeNewRoom(counts, 'NEW', 'another home', 60_000).verdict).toBe('ok')
    // The first one is an hour old, so there is space for one more.
    const later = judgeNewRoom(counts, 'NEW', 'home', NEW_ROOMS_WINDOW_MS)
    expect(later.verdict).toBe('ok')
    expect(judgeNewRoom(later.counts, 'NEWER', 'home', NEW_ROOMS_WINDOW_MS).verdict).toBe('tooManyFromYou')
  })

  test('a code that is in use is refused without counting', () => {
    const counts = openRooms(1, () => 'home')
    expect(judgeNewRoom(counts, 'R0', 'home', 1)).toEqual({ verdict: 'codeTaken', waitMs: 0, counts })
  })

  test('addresses are forgotten after an hour, open rooms are not', () => {
    expect(closeRooms(openRooms(2, () => 'home'), [], NEW_ROOMS_WINDOW_MS)).toEqual({ open: { R0: 0, R1: 0 }, made: {} })
  })

  test('the messages say what to do', () => {
    expect(refusalMessage('tooManyOpen', 0)).toContain('try again')
    expect(refusalMessage('tooManyFromYou', 90_000)).toContain('in 2 minutes')
  })
})
