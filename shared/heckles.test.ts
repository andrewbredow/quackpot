import { beforeEach, describe, expect, test } from 'vitest'
import * as config from './config.ts'
import { remarkSituation } from './heckles.ts'
import { checkClock, createRoom, handleAction, join, setConnected, upgradeRoom, type Tools } from './game.ts'
import { humor, type HeckleGroup } from './humor.ts'
import type { Action, Player, Question, Room } from './types.ts'
import { viewFor } from './view.ts'

const questions: Question[] = Array.from({ length: 80 }, (_, index) => ({
  kind: 'choice', difficulty: 'easy', category: ['Animals', 'Art'][index % 2],
  text: `Question ${index}`, answer: `Elephant ${index}`, wrong: ['Bee', 'Cow', 'Dog'],
}))

let time: number
let dice: number // 0: always heckle, 0.99: never
let tools: Tools
let room: Room
let ann: Player
let bob: Player
let cat: Player

beforeEach(() => {
  time = 0
  tools = { questions, now: () => time, random: Math.random }
  room = createRoom('DUCK', tools)
  ann = join(room, 'token-ann', 'Ann', false, tools)
  bob = join(room, 'token-bob', 'Bob', false, tools)
  cat = join(room, 'token-cat', 'Cat', false, tools)
  dice = 0
  tools.random = () => dice
})

function skipSuspense() {
  while (['calculating', 'countdown', 'finalIntro'].includes(room.phase)) {
    time = room.deadline!
    checkClock(room, tools)
  }
}
function act(player: Player, action: Action) {
  handleAction(room, player.id, action, tools)
  skipSuspense()
}
const start = () => act(ann, { type: 'start' })
const next = () => act(ann, { type: 'next' })
const answer = (player: Player, isRight: boolean, wager: number) =>
  act(player, { type: 'answer', answer: isRight ? room.round!.question.answer : 'My own secret words', wager })
/** Everyone answers: who is right, and with which wager. */
const round = (a: [boolean, number], b: [boolean, number], c: [boolean, number]) => {
  answer(ann, ...a)
  answer(bob, ...b)
  answer(cat, ...c)
}
const timeOut = () => {
  time = room.deadline! + config.GRACE_MS
  checkClock(room, tools)
  skipSuspense()
}
const heckle = (player: Player) => viewFor(room, player.id, time).heckle
const badge = (player: Player) => viewFor(room, player.id, time).yourBadge
const isFrom = (player: Player, ...groups: HeckleGroup[]) => {
  const line = heckle(player)
  return line !== null && groups.some((group) => humor.heckles[group].some(({ text }) => text.replace('{wager}', String(room.settings.rounds)) === line.text))
}

describe('each trigger', () => {
  test('wrong, in a typed game: from both lists, and only for that player', () => {
    start()
    round([false, 5], [false, 6], [true, 5])
    expect(isFrom(ann, 'wrong', 'wrongTyped')).toBe(true)
    expect(isFrom(bob, 'wrong', 'wrongTyped')).toBe(true)
    expect(heckle(cat)).toBeNull()
    expect(heckle(ann)).not.toEqual(heckle(bob))
  })

  test('wrong, in a multiple choice game: never about typing', () => {
    act(ann, { type: 'settings', settings: { mode: 'choice' } })
    for (let game = 0; game < 12; game++) {
      room.phase = 'lobby'
      start()
      dice = 0.001 * game
      act(ann, { type: 'answer', answer: 'Bee', wager: 5 })
      act(bob, { type: 'answer', answer: 'Bee', wager: 5 })
      answer(cat, true, 5)
      expect(isFrom(ann, 'wrong')).toBe(true)
    }
  })

  test('wrong with the 10', () => {
    start()
    round([false, 10], [false, 6], [true, 10])
    expect(isFrom(ann, 'wrongWithTopWager')).toBe(true)
    expect(heckle(cat)).toBeNull()
  })

  test('the highest wager is 5 or 15 in other games, and the line says so', () => {
    for (const rounds of [5, 15]) {
      room.phase = 'lobby'
      act(ann, { type: 'settings', settings: { rounds } })
      start()
      round([false, rounds], [false, 3], [true, 1])
      expect(isFrom(ann, 'wrongWithTopWager')).toBe(true)
      expect(heckle(ann)!.text).toContain(String(rounds))
      expect(heckle(ann)!.text).not.toContain('{')
      expect(isFrom(bob, 'wrong', 'wrongTyped')).toBe(true)
    }
  })

  test('right with the 1', () => {
    start()
    round([true, 1], [true, 2], [false, 3])
    expect(isFrom(ann, 'rightWithLowestWager')).toBe(true)
    expect(heckle(bob)).toBeNull()
  })

  test('the only one who missed it, even with a 10', () => {
    start()
    round([true, 5], [false, 10], [true, 5])
    expect(isFrom(bob, 'onlyOneMissedIt')).toBe(true)
    expect(heckle(ann)).toBeNull()
  })

  test('everybody missed it: the same line for all, also for a late joiner', () => {
    start()
    round([false, 5], [false, 10], [false, 1])
    expect(isFrom(ann, 'everybodyMissedIt')).toBe(true)
    expect(heckle(bob)).toEqual(heckle(ann))
    tools.random = Math.random
    expect(heckle(join(room, 'token-dan', 'Dan', false, tools))).toEqual(heckle(ann))
  })

  test('out of time', () => {
    start()
    answer(ann, true, 5)
    timeOut()
    expect(isFrom(bob, 'ranOutOfTime')).toBe(true)
  })

  test('someone whose phone is off does not count as missing it', () => {
    start()
    setConnected(room, cat.id, false, tools)
    answer(ann, true, 5)
    answer(bob, true, 5)
    expect(room.phase).toBe('reveal')
    expect(isFrom(cat, 'onlyOneMissedIt')).toBe(false)
  })

  test('the 1 and the 10 mean nothing special in the final', () => {
    start()
    for (let wager = 1; wager <= 10; wager++) {
      round([true, wager], [false, wager], [false, wager])
      next()
    }
    timeOut()
    for (const player of [ann, bob, cat]) act(player, { type: 'finalWager', wager: 10 })
    round([true, 0], [false, 0], [false, 0])
    expect(isFrom(bob, 'wrong', 'wrongTyped')).toBe(true)
  })

  test('right on the final with a bet of 0: always, unless heckles are off', () => {
    const toFinal = () => {
      start()
      for (let wager = 1; wager <= 10; wager++) {
        round([true, wager], [true, wager], [false, wager])
        next()
      }
      timeOut()
      act(ann, { type: 'finalWager', wager: 0 })
      act(bob, { type: 'finalWager', wager: 10 })
      act(cat, { type: 'finalWager', wager: 0 })
    }
    dice = 0.99 // nobody's turn to be heckled
    toFinal()
    round([true, 0], [true, 0], [false, 0])
    expect(isFrom(ann, 'rightWithZeroBet')).toBe(true)
    expect(heckle(bob)).toBeNull() // right, with points
    expect(heckle(cat)).toBeNull() // wrong
    act(ann, { type: 'correct', playerId: cat.id, correct: true })
    expect(isFrom(cat, 'rightWithZeroBet')).toBe(true)

    room.phase = 'lobby'
    act(ann, { type: 'settings', settings: { heckles: false } })
    toFinal()
    round([true, 0], [true, 0], [false, 0])
    expect(heckle(ann)).toBeNull()
  })

  test('a skipped question: for everyone, only while the next one is asked', () => {
    start()
    expect(heckle(bob)).toBeNull()
    round([true, 5], [true, 5], [true, 5])
    act(ann, { type: 'skip' })
    expect(isFrom(ann, 'hostSkipped')).toBe(true)
    expect(heckle(bob)).toEqual(heckle(ann))
    round([true, 5], [true, 5], [true, 5])
    next()
    expect(heckle(bob)).toBeNull()
  })

  test('waiting in the lobby', () => {
    act(ann, { type: 'leave' })
    let id = 0.1
    tools.random = () => (id += 0.01) // low enough to heckle, but a different player id
    join(room, 'token-eve', 'Eve', false, tools)
    expect(isFrom(bob, 'waitingInLobby')).toBe(true)
  })
})

describe('how often', () => {
  test('about one time in showAboutOneIn', () => {
    let count = 0
    tools.random = Math.random
    for (let game = 0; game < 600; game++) {
      room.phase = 'lobby'
      room.settings.heckles = true
      start()
      round([false, 5], [false, 6], [true, 5])
      if (heckle(ann)) count++
    }
    const expected = 600 / humor.heckleSettings.showAboutOneIn
    expect(count).toBeGreaterThan(expected * 0.7)
    expect(count).toBeLessThan(expected * 1.3)
  })

  test('no line twice in a game until the group runs out', () => {
    start()
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      round([false, i + 1], [false, i + 1], [true, i + 1])
      seen.push(heckle(ann)!.text, heckle(bob)!.text)
      next()
    }
    const groupSize = humor.heckles.wrong.length + humor.heckles.wrongTyped.length
    expect(groupSize).toBeGreaterThanOrEqual(seen.length)
    expect(new Set(seen).size).toBe(seen.length)
  })

  test('starts over once a group has run out, but not with the line just seen', () => {
    start()
    let previous = ''
    for (let i = 0; i < humor.heckles.hostSkipped.length + 2; i++) {
      round([true, 5], [true, 5], [true, 5])
      act(ann, { type: 'skip' })
      expect(isFrom(ann, 'hostSkipped')).toBe(true)
      expect(heckle(ann)!.text).not.toBe(previous)
      previous = heckle(ann)!.text
    }
  })
})

describe('switching heckles off', () => {
  test('hides them but keeps badges', () => {
    expect(room.settings.heckles).toBe(humor.heckleSettings.onByDefault)
    act(ann, { type: 'settings', settings: { heckles: false } })
    start()
    for (let i = 1; i <= 3; i++) {
      round([false, i], [false, i], [true, i])
      expect(heckle(ann)).toBeNull()
      if (i < 3) next()
    }
    expect(badge(ann)?.streak).toBe(3)
    act(ann, { type: 'skip' })
    expect(heckle(ann)).toBeNull()
  })
})

describe('streak badges', () => {
  test('appear when the streak gets there, and not in between', () => {
    start()
    const right: (number | undefined)[] = []
    const wrong: (number | undefined)[] = []
    for (let wager = 1; wager <= 10; wager++) {
      round([true, wager], [false, wager], [true, wager])
      right.push(badge(ann)?.streak)
      wrong.push(badge(bob)?.streak)
      next()
    }
    const expected = (badges: { streak: number }[]) =>
      Array.from({ length: 10 }, (_, index) => badges.find(({ streak }) => streak === index + 1)?.streak)
    expect(right).toEqual(expected(humor.streakBadges.right))
    expect(wrong).toEqual(expected(humor.streakBadges.wrong))
  })

  test('no answer continues a wrong streak, a skipped question changes nothing', () => {
    start()
    round([true, 1], [false, 1], [true, 1])
    next()
    answer(ann, true, 2)
    timeOut()
    next()
    round([false, 3], [true, 3], [true, 3])
    act(ann, { type: 'skip' })
    round([true, 3], [false, 3], [true, 3])
    expect(badge(ann)?.streak).toBe(3)
    expect(badge(bob)).toMatchObject(humor.streakBadges.wrong[0])
  })
})

test('a correction changes the badge and the heckle, and undoing it brings them back', () => {
  start()
  for (let i = 1; i <= 3; i++) {
    round([true, i], [true, i], [false, i])
    if (i < 3) next()
  }
  const before = heckle(cat)
  expect(isFrom(cat, 'onlyOneMissedIt')).toBe(true)
  expect(badge(cat)).toMatchObject(humor.streakBadges.wrong[0])

  act(ann, { type: 'correct', playerId: cat.id, correct: true })
  expect(heckle(cat)).toBeNull()
  expect(badge(cat)).toBeNull()
  act(ann, { type: 'correct', playerId: cat.id, correct: false })
  expect(heckle(cat)).toEqual(before)

  // Now Bob is wrong too, so Cat is no longer the only one.
  act(ann, { type: 'correct', playerId: bob.id, correct: false })
  expect(isFrom(cat, 'wrong', 'wrongTyped')).toBe(true)
})

test('only a real correction counts as help from the host', () => {
  start()
  round([false, 1], [true, 1], [false, 1])
  const [annRecord, bobRecord, catRecord] = room.history[0]
  act(ann, { type: 'correct', playerId: bob.id, correct: false })
  act(ann, { type: 'correct', playerId: bob.id, correct: true })
  act(ann, { type: 'correct', playerId: cat.id, correct: true })
  act(ann, { type: 'correct', playerId: ann.id, correct: true })
  expect([annRecord, bobRecord, catRecord].map((record) => record.gotHostHelp)).toEqual([false, false, true])
})

test("a typo is counted, and players' own words never end up in a joke", () => {
  start()
  const { answer: right } = room.round!.question
  act(ann, { type: 'answer', answer: right.replace('Elephant', 'Elefant'), wager: 1 })
  answer(bob, false, 1)
  answer(cat, false, 1)
  expect(room.history[0][0]).toMatchObject({ correct: true, typos: 2 })
  for (const player of [ann, bob, cat]) expect(JSON.stringify([heckle(player), badge(player)])).not.toContain('secret')
})

test('a room saved by an older version still works', () => {
  const old = structuredClone(room) as Partial<Room>
  delete old.heckles
  delete (old.settings as Partial<Room['settings']>).heckles
  room = upgradeRoom(old as Room, tools)
  expect(room.settings.heckles).toBe(true)
  start()
  round([false, 5], [false, 5], [true, 5])
  expect(isFrom(ann, 'wrong', 'wrongTyped')).toBe(true)
})

describe('remarks about the answers', () => {
  const say = (player: Player, text: string) => handleAction(room, player.id, { type: 'answer', answer: text, wager: 1 }, tools)
  const see = (player: Player) => viewFor(room, player.id, time)
  const remarks = (situation: 'severalAgree' | 'everyoneDiffers' | 'oneStandsAlone') => humor.answerRemarks[situation].map((line) => line.text)
  const rows = (...sizes: number[]) => sizes.map((size, index) => ({ id: `${index}`, text: `${index}`, playerIds: Array.from({ length: size }, (_, i) => `${index}-${i}`) }))

  test('fit the situation', () => {
    expect(remarkSituation(rows(1, 1))).toBeNull()
    expect(remarkSituation(rows(2))).toBeNull()
    expect(remarkSituation(rows(1, 1, 1))).toBe('everyoneDiffers')
    expect(remarkSituation(rows(2, 1))).toBe('oneStandsAlone')
    expect(remarkSituation(rows(1, 9))).toBe('oneStandsAlone')
    expect(remarkSituation(rows(3))).toBe('severalAgree')
    expect(remarkSituation(rows(3, 2, 1))).toBe('severalAgree')
    expect(remarkSituation(rows(2, 2))).toBeNull()
    expect(remarkSituation(rows(2, 1, 1))).toBeNull()
  })

  test('only reach players who have answered, and the space is there before the line', () => {
    start()
    say(ann, 'same')
    expect(see(ann)).toMatchObject({ hasRemarkSpace: true, remark: null })
    say(bob, 'other')
    expect(see(cat)).toMatchObject({ hasRemarkSpace: false, remark: null })
    say(cat, 'same')
    expect(room.phase).toBe('calculating')
    for (const player of [ann, bob, cat]) expect(remarks('oneStandsAlone')).toContain(see(player).remark!.text)
    skipSuspense()
    expect(see(ann)).toMatchObject({ hasRemarkSpace: false, remark: null })
  })

  test('count in words, keep up with the answers, and never quote one', () => {
    const more = ['Dan', 'Eve', 'Fay'].map((name) => join(room, `token-${name}`, name, false, tools))
    start()
    for (const player of [ann, bob, cat]) say(player, 'my own words')
    const first = see(ann).remark!.text
    expect(first).toMatch(/^Three /)
    expect(remarks('severalAgree').map((text) => text.replace('{count}', 'Three'))).toContain(first)
    say(more[0], 'my own words')
    expect(see(ann).remark!.text).toBe(first.replace('Three', 'Four'))
    expect(first).not.toContain('my own words')
  })

  test('not with heckles off, on other turns, or with two players', () => {
    act(ann, { type: 'settings', settings: { heckles: false } })
    start()
    for (const player of [ann, bob]) say(player, 'same')
    expect(see(ann)).toMatchObject({ hasRemarkSpace: false, remark: null })

    room.settings.heckles = true
    dice = 0.99
    timeOut()
    next()
    for (const player of [ann, bob]) say(player, 'same')
    expect(see(ann).hasRemarkSpace).toBe(false)

    dice = 0
    act(ann, { type: 'remove', playerId: cat.id })
    skipSuspense()
    next()
    say(ann, 'same')
    expect(see(ann).hasRemarkSpace).toBe(false)
  })
})
