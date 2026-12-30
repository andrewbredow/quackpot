import { beforeEach, describe, expect, test } from 'vitest'
import * as config from './config.ts'
import { checkClock, createRoom, currentScore, handleAction, join, setConnected, upgradeRoom, type Tools } from './game.ts'
import type { Action, Player, Room, RoomView } from './types.ts'
import { viewFor } from './view.ts'
import { categoryGroups, findCategoryMistakes, pickCategories } from './wordCategories.ts'
import { findWordHumorMistakes, wordHumor } from './wordHumor.ts'
import { countStack, hasWordFrom, isBlank, isSameAnswer, startsWithLetter } from './wordMatching.ts'
import { currentRound, fillInLetter, situationOf } from './words.ts'

let time: number
let tools: Tools
let room: Room
let ann: Player
let bob: Player
let cat: Player
let dot: Player

beforeEach(() => {
  time = 1_000_000
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  tools = { questions: [], now: () => time, random }
  room = createRoom('DUCK', tools, 'words')
  ;[ann, bob, cat, dot] = ['Ann', 'Bob', 'Cat', 'Dot'].map((name) => join(room, `token-${name}`, name, false, tools))
  act(ann, { type: 'settings', settings: { words: { categories: 6, rounds: 2 } } })
})

const act = (player: Player, action: Action) => handleAction(room, player.id, action, tools)
const view = (player: Player): RoomView => viewFor(room, player.id, time)
const review = (player = ann) => view(player).words!.review!
function passTime() {
  time = room.deadline! + config.GRACE_MS
  checkClock(room, tools)
}

/** Starts the game with a letter and categories we know. None is about people, unless it says so. */
function startWriting(letter = 'P', people: number[] = []) {
  act(ann, { type: 'start' })
  fixRound(letter, people)
}
function fixRound(letter: string, people: number[] = []) {
  Object.assign(currentRound(room), { letter, categories: currentRound(room).categories.map(({ text }, index) => ({ text, isPerson: people.includes(index) })) })
  passTime()
  expect(room.phase).toBe('writing')
}
function write(player: Player, ...answers: string[]) {
  act(player, { type: 'sheet', answers, isDone: true })
}
const thumb = (player: Player, author: Player, thumb: 'up' | 'down' | null, category = 1) => act(player, { type: 'thumb', category, rowId: author.id, thumb })
function finishReview() {
  while (room.phase === 'review') act(ann, { type: 'next' })
}

describe('matching', () => {
  test('the letter', () => {
    expect(startsWithLetter('Pancakes', 'P', false)).toBe(true)
    expect(startsWithLetter('  the PANCAKES', 'P', false)).toBe(true)
    expect(startsWithLetter('“Élan”', 'E', false)).toBe(true)
    expect(startsWithLetter('The', 'T', false)).toBe(true)
    expect(startsWithLetter('the lion king', 'T', false)).toBe(false)
    expect(startsWithLetter('Big Pancakes', 'P', false)).toBe(false)
    expect(startsWithLetter('Dolly Parton', 'P', true)).toBe(true)
    expect(startsWithLetter('Dolly Parton', 'P', false)).toBe(false)
  })
  test('stacking points, for any number of words', () => {
    const count = (answer: string, letter = 'P', isPerson = false) => countStack(answer, letter, isPerson)
    expect([count('Pan the Man'), count('Peter Pan'), count('Peter Piper’s pickles'), count('Purple polka-dot pig pajamas')]).toEqual([1, 2, 3, 4])
    expect(count('Tim the Cat', 'T')).toBe(1)
    expect(count('Big Peter Pan')).toBe(0)
    expect(count('Dolly Parton', 'P', true)).toBe(1)
  })
  test('an F and a D', () => {
    expect([fillInLetter('It’s a {letter}!', 'D'), fillInLetter('It’s a {letter}!', 'F'), fillInLetter('Get {letter}.', 'A')]).toEqual(['It’s a D!', 'It’s an F!', 'Get A.'])
  })
  test('the same answer', () => {
    for (const [a, b] of [['Pancake', 'the pancakes'], ['pankake', 'Pancake'], ['Hot dog', 'hotdog'], ['Café', 'cafe']]) expect(isSameAnswer(a, b)).toBe(true)
    for (const [a, b] of [['bear', 'beer'], ['pea', 'pear'], ['Paris', 'Parks']]) expect(isSameAnswer(a, b)).toBe(false)
  })
  test('blanks and words that win awards', () => {
    expect([isBlank('  '), isBlank('?!'), isBlank('a')]).toEqual([true, true, false])
    expect(hasWordFrom('Some Melons', ['melon'])).toBe(true)
    expect(hasWordFrom('A class act', ['ass'])).toBe(false)
  })
})

test('the files have no mistakes', () => {
  expect(findCategoryMistakes(categoryGroups)).toEqual([])
  expect(findWordHumorMistakes(wordHumor)).toEqual([])
  expect(findCategoryMistakes({ food: ['One'] })).toHaveLength(2)
  expect(findWordHumorMistakes({})).not.toEqual([])
})

describe('categories', () => {
  test('a list is a mix of all groups, without repeats', () => {
    const list = pickCategories(12, [], tools.random)
    const perGroup = Object.values(categoryGroups).map((group) => list.filter(({ text }) => group.includes(text)).length)
    expect(new Set(list.map(({ text }) => text)).size).toBe(12)
    expect(perGroup.every((count) => count === 1 || count === 2)).toBe(true)
  })
  test('none comes back until its group runs out, and then it goes on', () => {
    const used: string[] = []
    for (let round = 0; round < 8; round++) used.push(...pickCategories(12, used, tools.random).map(({ text }) => text))
    expect(new Set(used).size).toBe(used.length)
    for (let round = 0; round < 30; round++) used.push(...pickCategories(12, used, tools.random).map(({ text }) => text))
  })
})

describe('a round', () => {
  test('goes from the letter to writing, and tells the categories only then', () => {
    act(ann, { type: 'start' })
    expect(room.phase).toBe('letter')
    expect(view(bob).words!.line!.text).not.toContain('{')
    expect(view(bob).words!.categories).toEqual([])
    passTime()
    expect(view(bob).words!.categories).toHaveLength(6)
    expect(view(bob).roundNumber).toBe(1)
  })

  test('never shows what others are writing', () => {
    startWriting()
    act(ann, { type: 'sheet', answers: ['Pumpernickel'], isDone: false })
    expect(JSON.stringify(view(bob))).not.toContain('Pumpernickel')
    expect(view(ann).words!.yourAnswers[0]).toBe('Pumpernickel')
  })

  test('ends when everyone is done, and someone can take that back', () => {
    startWriting()
    for (const player of [ann, bob, cat]) write(player, 'Pie')
    act(ann, { type: 'sheet', answers: ['Pizza'], isDone: false })
    write(dot, 'Pear')
    expect(room.phase).toBe('writing')
    write(ann, 'Pizza')
    expect(room.phase).toBe('review')
  })

  test('ends on time with what was sent so far', () => {
    startWriting()
    act(ann, { type: 'sheet', answers: ['Pie'], isDone: false })
    passTime()
    expect(review().rows.map((row) => row.text)).toEqual(['Pie'])
  })

  test('does not wait for someone who left', () => {
    startWriting()
    for (const player of [ann, bob, cat]) write(player, 'Pie')
    setConnected(room, dot.id, false, tools)
    expect(room.phase).toBe('review')
  })

  test('survives nonsense from a phone', () => {
    startWriting()
    for (const answers of [null, 'Pie', [1, {}, null], Array(500).fill('P'.repeat(500))]) act(ann, { type: 'sheet', answers: answers as unknown as string[], isDone: true })
    expect(currentRound(room).sheets[ann.id].answers).toHaveLength(6)
    expect(currentRound(room).sheets[ann.id].answers[0]).toHaveLength(config.MAX_WORD_LENGTH)
    passTime()
    for (const category of [1, 99, -1, 0.5, null, 'x']) {
      act(bob, { type: 'thumb', category: category as number, rowId: 'nobody', thumb: 'down' })
      act(bob, { type: 'lookBack', category: category as number })
    }
    act(bob, { type: 'thumb', category: 1, rowId: ann.id, thumb: 'sideways' as 'up' })
    act(ann, { type: 'rule', rowId: null as unknown as string, counts: true })
  })
})

describe('answers', () => {
  test('the same one cancels out, a wrong letter and a repeat do not count', () => {
    startWriting('P', [1])
    write(ann, 'Pancakes', 'Dolly Parton', 'Pie')
    write(bob, 'pancake', 'Peter Pan', 'Pancake')
    write(cat, 'Waffles', '', 'Pancakes')
    write(dot, 'Pear', 'Elvis', '')
    expect(review().rows.map(({ text, points, reason }) => [text, points, reason])).toEqual([['Pear', 1, null], ['Pancakes', 0, 'same'], ['Waffles', 0, 'letter']])
    act(ann, { type: 'next' })
    expect(review().rows.map(({ text, points }) => [text, points])).toEqual([['Dolly Parton', 1], ['Peter Pan', 2], ['Elvis', 0]])
    expect(review().blankIds).toEqual([cat.id])
    act(ann, { type: 'next' })
    // Bob used it before, so Cat's still is the only one.
    expect(review().rows.map(({ text, points, reason }) => [text, points, reason])).toEqual([['Pie', 1, null], ['Pancakes', 1, null], ['Pancake', 0, 'repeat']])
  })

  test('three words are three points', () => {
    startWriting()
    write(ann, 'Peter Piper’s pickles')
    passTime()
    expect(review().rows[0].points).toBe(3)
  })

  test('stacking points can be off', () => {
    act(ann, { type: 'settings', settings: { words: { stackingPoints: false } } })
    startWriting()
    write(ann, 'Peter Pan')
    passTime()
    expect(review().rows[0].points).toBe(1)
  })

  test('it takes more than half of the others to throw one out, and everyone sees who', () => {
    startWriting()
    write(ann, 'Pebbles')
    passTime()
    thumb(ann, ann, 'down') // not your own
    thumb(bob, ann, 'down')
    thumb(bob, ann, 'down')
    thumb(cat, ann, 'up')
    expect(review(dot).rows[0]).toMatchObject({ thumbs: { up: [cat.id], down: [bob.id] }, needed: 2, points: 1 })
    thumb(cat, ann, 'down')
    expect(review().rows[0]).toMatchObject({ points: 0, reason: 'votedOut', thumbs: { up: [], down: [bob.id, cat.id] } })
    expect(wordHumor.review.votedOut).toContainEqual(view(ann).words!.line)
    thumb(cat, ann, 'up')
    expect(review().rows[0].points).toBe(1)
    expect(view(ann).words!.line).toBeNull()
    thumb(cat, ann, null)
    expect(review().rows[0].thumbs).toEqual({ up: [], down: [bob.id] })
  })

  test('a thumb can change until the next round, and the scores follow', () => {
    startWriting()
    write(ann, 'Pebbles', 'Pie')
    passTime()
    thumb(bob, ann, 'down', 2) // hasn't been shown yet
    act(bob, { type: 'lookBack', category: 2 })
    expect(review(bob)).toMatchObject({ number: 1, isLookingBack: false })
    act(ann, { type: 'next' })
    expect(review().rows[0].thumbs.down).toEqual([])

    act(bob, { type: 'lookBack', category: 1 })
    expect(review(bob)).toMatchObject({ number: 1, isLookingBack: true })
    expect(review(cat)).toMatchObject({ number: 2, isLookingBack: false })
    thumb(bob, ann, 'down', 1)
    thumb(cat, ann, 'down', 1)
    expect(review(bob).rows[0].reason).toBe('votedOut')
    act(ann, { type: 'next' })
    expect(review(bob)).toMatchObject({ number: 3, isLookingBack: false })

    finishReview()
    expect(currentScore(room, ann.id)).toBe(1)
    act(bob, { type: 'lookBack', category: 1 })
    expect(review(bob).number).toBe(1)
    expect(view(cat).words!.review).toBeNull()
    thumb(bob, ann, 'up', 1)
    expect(currentScore(room, ann.id)).toBe(2)
    act(bob, { type: 'lookBack', category: null })
    expect(view(bob).words!.review).toBeNull()

    act(ann, { type: 'next' })
    thumb(bob, ann, 'down', 1) // too late
    expect(currentScore(room, ann.id)).toBe(2)
  })

  test('the host has the last word, and nobody else', () => {
    startWriting()
    write(ann, 'Pebbles')
    write(bob, 'Waffles')
    passTime()
    expect(() => act(bob, { type: 'rule', rowId: bob.id, counts: true })).toThrow('Only the host')
    act(ann, { type: 'rule', rowId: bob.id, counts: true })
    expect(review().rows[1]).toMatchObject({ points: 1, byHost: true, gotHostHelp: true })
    act(ann, { type: 'rule', rowId: bob.id, counts: false })
    expect(review().rows[1]).toMatchObject({ points: 0, byHost: false, reason: 'letter' })
    act(ann, { type: 'rule', rowId: ann.id, counts: false })
    expect(review().rows[0]).toMatchObject({ points: 0, byHost: true, canVote: false })
    act(ann, { type: 'rule', rowId: ann.id, counts: true })
    expect(review().rows[0]).toMatchObject({ points: 1, byHost: false })
  })

  test('someone who leaves takes their answers and vote along', () => {
    startWriting()
    for (const [player, word] of [[ann, 'Pie'], [bob, 'Pea'], [cat, 'Pig']] as const) write(player, word)
    passTime()
    thumb(cat, ann, 'down')
    act(cat, { type: 'leave' })
    expect(review().rows.map(({ text, thumbs }) => [text, thumbs.down.length])).toEqual([['Pie', 0], ['Pea', 0]])
    finishReview()
    expect(room.phase).toBe('scores')
  })

  test('what there is to say about them', () => {
    const row = (count: number, problem: 'same' | 'letter' | null = null) => ({ id: 'x', text: 'x', playerIds: Array(count).fill('x'), problem, stack: 1 })
    expect(situationOf([])).toBe('nobodyHadOne')
    expect(situationOf([row(1)])).toBe('onlyOne')
    expect(situationOf([row(1, 'letter')])).toBeNull()
    expect(situationOf([row(3, 'same')])).toBe('allTheSame')
    expect(situationOf([row(2, 'same')])).toBe('someTheSame')
    expect(situationOf([row(1), row(1), row(1)])).toBe('allDifferent')
  })
})

describe('scores', () => {
  test('add up over the rounds, and change when the host goes back', () => {
    startWriting()
    write(ann, 'Pie', 'Peter Pan')
    write(bob, 'Pea')
    passTime()
    finishReview()
    expect(view(ann).results!.map((result) => result.points)).toEqual([3, 1, 0, 0])
    act(ann, { type: 'back' })
    for (let i = 0; i < 5; i++) act(ann, { type: 'back' })
    expect(review().number).toBe(1)
    act(ann, { type: 'rule', rowId: bob.id, counts: false })
    finishReview()
    expect([ann, bob].map((player) => currentScore(room, player.id))).toEqual([3, 0])

    const firstLetter = currentRound(room).letter
    act(ann, { type: 'next' })
    expect(view(ann).roundNumber).toBe(2)
    fixRound('S')
    expect(firstLetter).toBe('P')
    write(bob, 'Soap')
    passTime()
    finishReview()
    expect([ann, bob].map((player) => currentScore(room, player.id))).toEqual([3, 1])
    act(ann, { type: 'next' })
    expect(room.phase).toBe('awards')
    expect(view(ann).awards[0]).toMatchObject({ id: 'topDuck', playerIds: [ann.id] })
    expect(view(ann).players.map((player) => player.score)).toEqual([3, 1, 0, 0])
    act(ann, { type: 'start' })
    expect(currentScore(room, ann.id)).toBe(0)
  })

  test('the host can end the game after any round', () => {
    startWriting()
    write(ann, 'Pie')
    act(ann, { type: 'endGame' })
    expect(room.phase).toBe('writing')
    passTime()
    finishReview()
    expect(() => act(bob, { type: 'endGame' })).toThrow('Only the host')
    act(ann, { type: 'endGame' })
    expect(room.phase).toBe('awards')
    expect(room.awards[0]).toMatchObject({ id: 'topDuck', playerIds: [ann.id] })
  })

  test('only the host goes on', () => {
    startWriting()
    passTime()
    expect(() => act(bob, { type: 'next' })).toThrow('Only the host')
  })

  test('every round has another joke about the letter, also in the next games', () => {
    act(ann, { type: 'settings', settings: { words: { rounds: 4 } } })
    const { length } = wordHumor.letter.lines
    for (let game = 0; game < 8; game++) {
      act(ann, { type: 'start' })
      for (let round = 1; round <= 4; round++) {
        const used = room.words.usedBirths
        expect(new Set(used).size).toBe(used.length)
        if (game * 4 + round === length) expect(used).toHaveLength(length)
        passTime()
        passTime()
        finishReview()
        act(ann, { type: 'next' })
      }
    }
  })

  test('a room plays every letter before one comes back', () => {
    act(ann, { type: 'settings', settings: { words: { rounds: 4 } } })
    const letters: string[] = []
    for (let game = 0; game < 7; game++) {
      act(ann, { type: 'start' })
      for (let round = 1; round <= 4; round++) {
        letters.push(currentRound(room).letter)
        passTime()
        passTime()
        finishReview()
        act(ann, { type: 'next' })
      }
    }
    expect(new Set(letters.slice(0, 20)).size).toBe(20)
    letters.forEach((letter, index) => expect(letters.slice(Math.max(0, index - 5), index)).not.toContain(letter))
  })
})

describe('awards', () => {
  /** Plays both rounds with the same sheets for everyone, and returns everyone's awards. */
  function awardsAfter(sheets: [Player, string[]][], votes: [Player, Player][] = []) {
    act(ann, { type: 'start' })
    for (const letter of ['P', 'P']) {
      fixRound(letter)
      for (const [player, answers] of sheets) write(player, ...answers)
      if (room.phase === 'writing') passTime()
      for (const [voter, author] of votes) thumb(voter, author, 'down')
      finishReview()
      act(ann, { type: 'next' })
    }
    return [...room.awards, ...Object.values(room.personalAwards)]
  }
  const best = ['Pig', 'Pan', 'Pot', 'Pin', 'Pal', 'Pub']

  test('potty mouth quotes toilet talk', () => {
    const award = awardsAfter([[ann, best], [bob, ['Poop']]]).find(({ id }) => id === 'pottyMouth')
    expect(award).toMatchObject({ playerIds: [bob.id], detail: 'Wrote “Poop” and 1 more like it' })
  })
  test('swears have an award of their own, and are never repeated', () => {
    const awards = awardsAfter([[ann, best], [bob, ['Pissed-off poop, damn it all', 'Plain damn poop']]])
    expect(awards.find(({ id }) => id === 'duckingProfane')).toMatchObject({ playerIds: [bob.id], detail: 'Wrote 4 things we won’t repeat' })
    expect(awards.some(({ detail }) => /damn/i.test(detail))).toBe(false)
  })
  test('dirty mind', () => {
    expect(awardsAfter([[ann, best], [bob, ['Pickles']]]).find(({ id }) => id === 'dirtyMind')?.playerIds).toEqual([bob.id])
  })
  test('everyone gets one, also without a single answer', () => {
    awardsAfter([])
    expect(Object.keys(room.personalAwards)).toHaveLength(0) // nobody handed anything in
    act(ann, { type: 'toLobby' })
    awardsAfter([[ann, []], [bob, []], [cat, []], [dot, []]])
    expect(Object.keys(room.personalAwards)).toHaveLength(4)
  })
  test('finishing first only counts before the time is up', () => {
    act(ann, { type: 'start' })
    for (let round = 0; round < 2; round++) {
      passTime()
      time = room.deadline! + 100
      write(bob, 'Pie')
      write(cat, 'Pig')
      passTime()
      finishReview()
      act(ann, { type: 'next' })
    }
    expect([...room.awards, ...Object.values(room.personalAwards)].some(({ id }) => id === 'earlyBird')).toBe(false)
  })
})

describe('settings and older rooms', () => {
  test('only known values', () => {
    act(ann, { type: 'settings', settings: { words: { rounds: 99, seconds: 7, categories: 12 } } })
    expect(room.settings.words).toEqual({ rounds: 2, categories: 12, seconds: 180, stackingPoints: true })
  })
  test('the time follows the number of categories, until the host picks one', () => {
    const secondsAfter = (words: Partial<Room['settings']['words']>) => {
      act(ann, { type: 'settings', settings: { words } })
      return room.settings.words.seconds
    }
    expect([3, 6, 9, 12].map((categories) => secondsAfter({ categories }))).toEqual([45, 90, 150, 180])
    expect(config.WORD_SECONDS_CHOICES).toEqual(expect.arrayContaining(Object.values(config.WORD_DEFAULT_SECONDS)))
    expect(secondsAfter({ seconds: 240 })).toBe(240)
    expect(secondsAfter({ categories: 12 })).toBe(240) // it already was 12
  })
  test('rooms don’t share them', () => {
    expect(createRoom('POND', tools).settings.words.rounds).toBe(3)
    expect(config.DEFAULT_SETTINGS.words.rounds).toBe(3)
  })
  test('a room from before there was a choice is trivia', () => {
    const { game: _, words: __, ...old } = structuredClone(createRoom('POND', tools))
    const { words: ___, ...settings } = old.settings
    const upgraded = upgradeRoom({ ...old, settings } as unknown as Room, tools)
    expect(upgraded.game).toBe('trivia')
    expect(upgraded.settings.words.categories).toBe(12)
  })
})
