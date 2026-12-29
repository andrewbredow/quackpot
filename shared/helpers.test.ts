import { beforeEach, describe, expect, test } from 'vitest'
import { askedQuestions } from '../scripts/data.ts'
import * as config from './config.ts'
import { checkClock, createRoom, finishPhase, handleAction, join, setConnected, upgradeRoom, type Tools } from './game.ts'
import { hintFor } from './helpers.ts'
import { humor } from './humor.ts'
import { isTypedAnswerRight } from './matching.ts'
import { needsChoices } from './questions.ts'
import type { Action, Player, Question, Room, Settings } from './types.ts'
import { viewFor } from './view.ts'

const questions: Question[] = Array.from({ length: 60 }, (_, index) => ({
  kind: 'choice', difficulty: 'easy', category: ['Animals', 'Art', 'Music'][index % 3],
  text: `Question ${index}`, answer: `Elephant ${index}`, wrong: ['Bee', 'Cow', 'Dog'],
}))

let time: number
let tools: Tools
let room: Room
let ann: Player
let bob: Player
let cat: Player

function newRoom(settings: Partial<Settings> = {}, list = questions) {
  time = 0
  tools = { questions: list, now: () => time, random: Math.random }
  room = createRoom('DUCK', tools)
  ann = join(room, 'token-ann', 'Ann', false, tools)
  bob = join(room, 'token-bob', 'Bob', false, tools)
  cat = join(room, 'token-cat', 'Cat', false, tools)
  act(ann, { type: 'settings', settings: { rounds: 5, ...settings } })
  act(ann, { type: 'helpers', playerId: bob.id, isOn: true })
}
const act = (player: Player, action: Action) => handleAction(room, player.id, action, tools)
const see = (player: Player) => viewFor(room, player.id, time)
const start = () => {
  act(ann, { type: 'start' })
  finishPhase(room, tools) // the countdown
}
const say = (player: Player, answer: string, wager: number | null = 1) => act(player, { type: 'answer', answer, wager })
function toReveal() {
  for (let i = 0; i < 3 && room.phase !== 'reveal'; i++) {
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools)
  }
}
function nextQuestion() {
  toReveal()
  act(ann, { type: 'next' })
}

function playUntil(phase: Room['phase']) {
  for (let i = 0; i < 100 && room.phase !== phase; i++) {
    if (room.phase === 'reveal') act(ann, { type: 'next' })
    else finishPhase(room, tools)
  }
}

beforeEach(() => newRoom())

describe('turning helpers on', () => {
  test('only the host can, only in the lobby, also for themselves', () => {
    expect(() => act(bob, { type: 'helpers', playerId: cat.id, isOn: true })).toThrow('host')
    expect(cat.hasHelpers).toBeFalsy()
    act(ann, { type: 'helpers', playerId: ann.id, isOn: true })
    expect(see(ann)).toMatchObject({ helperIds: [ann.id, bob.id], yourHelpers: ['peek', 'crumbs'] })
    act(ann, { type: 'helpers', playerId: ann.id, isOn: false })
    expect(see(ann).yourHelpers).toBeNull()
    start()
    act(ann, { type: 'helpers', playerId: cat.id, isOn: true })
    expect(cat.hasHelpers).toBeFalsy()
  })

  test('nobody but the host and that player is told', () => {
    expect(see(cat)).toMatchObject({ helperIds: null, yourHelpers: null })
    expect(see(bob)).toMatchObject({ helperIds: null, yourHelpers: ['peek', 'crumbs'] })
    // What Cat gets is the same as if Bob had none.
    const before = JSON.stringify(see(cat))
    act(ann, { type: 'helpers', playerId: bob.id, isOn: false })
    expect(JSON.stringify(see(cat))).toBe(before)
  })

  test('stays after reconnecting, and a new host sees it and can change it', () => {
    setConnected(room, bob.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools)
    expect(see(bob).yourHelpers).toHaveLength(2)
    act(ann, { type: 'leave' })
    expect(room.hostId).toBe(bob.id)
    expect(see(bob).helperIds).toEqual([bob.id])
    act(bob, { type: 'helpers', playerId: cat.id, isOn: true })
    expect(see(cat).yourHelpers).toHaveLength(2)
  })
})

describe('Peeking Duck', () => {
  test('shows one answer, without the wager or whether it is right', () => {
    start()
    expect(see(bob).peekIds).toEqual([]) // nobody has locked in yet
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(bob).yourHelpers).toContain('peek')

    say(ann, 'My guess', 4)
    say(cat, 'Another guess', 5)
    expect(see(bob).peekIds).toEqual([ann.id, cat.id])
    act(bob, { type: 'peek', playerId: ann.id })
    const view = see(bob)
    expect(view.yourPeek).toMatchObject({ playerId: ann.id, name: 'Ann', answer: 'My guess' })
    expect(Object.keys(view.yourPeek!).sort()).toEqual(['answer', 'line', 'name', 'playerId'])
    expect(view).toMatchObject({ answers: null, correctAnswer: null, results: null, yourAnswer: null, peekIds: [], yourHelpers: ['crumbs'] })
    expect(JSON.stringify(view)).not.toContain('Another guess')
    expect(JSON.stringify(view)).not.toContain(room.round!.question.answer)
    say(bob, 'my guess', 2) // and still has to answer
    expect(room.round!.submissions[bob.id].answer).toBe('my guess')
  })

  test('only the player who was copied is told, by name', () => {
    start()
    say(ann, 'One')
    say(cat, 'Two')
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(ann).copiedLines).toHaveLength(1)
    const line = see(ann).copiedLines[0].text
    expect(humor.helpers.copied.lines.map(({ text }) => text.replace('{name}', 'Bob'))).toContain(line)
    expect(see(cat).copiedLines).toEqual([])
    expect(JSON.stringify(see(cat))).not.toContain(line)
    expect(see(ann)).toMatchObject({ yourPeek: null, yourHelpers: null })
  })

  test('once per game, also after reconnecting; the next game has a new one', () => {
    join(room, 'token-dan', 'Dan', false, tools) // still thinking, so the question stays open
    start()
    say(ann, 'One')
    say(cat, 'Two')
    act(bob, { type: 'peek', playerId: ann.id })
    act(bob, { type: 'peek', playerId: cat.id })
    expect(see(bob).yourPeek!.answer).toBe('One')
    setConnected(room, bob.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools)
    expect(see(bob).yourPeek!.answer).toBe('One')
    nextQuestion()
    expect(see(bob)).toMatchObject({ yourPeek: null, yourHelpers: ['crumbs'] })
    say(ann, 'Three', 2)
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(bob).yourPeek).toBeNull()

    playUntil('awards')
    expect(see(bob).yourHelpers).toEqual(['peek', 'crumbs'])
    start()
    expect(see(bob).yourHelpers).toEqual(['peek', 'crumbs'])
  })

  test('not without helpers, not at yourself, not after answering, nor at someone who ran out of time', () => {
    start()
    say(cat, 'Two')
    act(ann, { type: 'peek', playerId: cat.id }) // Ann has no helpers
    expect(see(ann)).toMatchObject({ yourPeek: null, peekIds: [] })
    act(ann, { type: 'answer', answer: '', wager: null })
    expect(see(bob).peekIds).toEqual([cat.id])
    for (const playerId of [ann.id, bob.id, 'nobody', undefined, 5]) act(bob, { type: 'peek', playerId } as Action)
    expect(see(bob).yourPeek).toBeNull()

    newRoom()
    start()
    say(cat, 'Two')
    say(bob, 'Three')
    act(bob, { type: 'peek', playerId: cat.id })
    expect(see(bob)).toMatchObject({ yourPeek: null, yourHelpers: ['peek', 'crumbs'] })
  })

  test('in the final too', () => {
    start()
    playUntil('vote')
    act(bob, { type: 'peek', playerId: ann.id })
    finishPhase(room, tools)
    finishPhase(room, tools)
    expect(see(bob).isFinal).toBe(true)
    say(ann, 'Final answer', null)
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(bob).yourPeek!.answer).toBe('Final answer')
  })
})

describe('Breadcrumbs', () => {
  test('freeform: the start of the answer and nothing more', () => {
    start()
    act(bob, { type: 'crumbs' })
    expect(see(bob)).toMatchObject({ yourCrumbs: { hint: { start: 'El', isLastName: false } }, yourHelpers: ['peek'] })
    expect(JSON.stringify(see(bob))).not.toContain('Elephant')
    expect(JSON.stringify(see(cat))).not.toContain('yourCrumbs":{')
    const first = JSON.stringify(see(bob).yourCrumbs)
    act(bob, { type: 'crumbs' })
    expect(JSON.stringify(see(bob).yourCrumbs)).toBe(first)
  })

  test('multiple choice: two wrong options go, for that player only, and stay away', () => {
    newRoom({ mode: 'choice' })
    start()
    const all = room.round!.options!
    act(bob, { type: 'crumbs' })
    const left = see(bob).question!.options!
    expect(left).toHaveLength(2)
    expect(left).toContain(room.round!.question.answer)
    expect(all.filter((option) => left.includes(option))).toEqual(left) // in the same order
    expect(see(ann).question!.options).toEqual(all)
    setConnected(room, bob.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools)
    expect(see(bob).question!.options).toEqual(left)
    say(bob, all.find((option) => !left.includes(option))!)
    expect(see(bob).yourAnswer).toBeNull()
    say(bob, left[0])
    expect(see(bob).yourAnswer).toBe(left[0])
  })

  test('not on true or false, and then it is not used up', () => {
    newRoom({}, questions.map((question) => ({ ...question, kind: 'truefalse', answer: 'True', wrong: ['False'] })))
    start()
    act(bob, { type: 'crumbs' })
    expect(see(bob)).toMatchObject({ yourCrumbs: null, yourHelpers: ['peek', 'crumbs'] })
    say(ann, 'True')
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(bob).yourPeek!.answer).toBe('True')
  })

  test('both on the same question', () => {
    start()
    say(ann, 'One')
    act(bob, { type: 'crumbs' })
    act(bob, { type: 'peek', playerId: ann.id })
    expect(see(bob).yourHelpers).toEqual([])
    expect(see(bob).yourPeek).not.toBeNull()
    expect(see(bob).yourCrumbs).not.toBeNull()
  })
})

test('one of each for every five questions, and one of each per question', () => {
  for (const [rounds, count] of [[5, 1], [10, 2], [15, 3]]) {
    newRoom({ rounds })
    const all = [...Array(count).fill('peek'), ...Array(count).fill('crumbs')]
    expect(see(bob).yourHelpers).toEqual(all)
    start()
    for (let used = 0; used <= count; used++) {
      say(ann, 'One', used + 1)
      say(cat, 'Two', used + 1)
      expect(see(bob).peekIds).toHaveLength(used < count ? 2 : 0)
      for (const other of [ann, cat]) act(bob, { type: 'peek', playerId: other.id }) // the second one does nothing
      act(bob, { type: 'crumbs' })
      act(bob, { type: 'crumbs' })
      if (used < count) expect(see(bob).yourPeek!.playerId).toBe(ann.id)
      else expect(see(bob)).toMatchObject({ yourPeek: null, yourCrumbs: null })
      expect(see(bob).yourHelpers).toHaveLength(Math.max(0, 2 * (count - used - 1)))
      if (used < count) nextQuestion()
    }
  }
})

test('what is left can be used in the final, and it does not add one', () => {
  start()
  act(bob, { type: 'crumbs' })
  playUntil('vote')
  finishPhase(room, tools)
  finishPhase(room, tools)
  expect(see(bob)).toMatchObject({ isFinal: true, yourHelpers: ['peek'] })
})

test('a skipped question gives back only one of them', () => {
  newRoom({ rounds: 10 })
  start()
  act(bob, { type: 'crumbs' })
  nextQuestion()
  act(bob, { type: 'crumbs' })
  expect(see(bob).yourHelpers).toEqual(['peek', 'peek'])
  toReveal()
  act(ann, { type: 'skip' })
  expect(see(bob).yourHelpers).toEqual(['peek', 'peek', 'crumbs'])
})

test('a skipped question gives back what was used for it, but not what was used before', () => {
  start()
  act(bob, { type: 'crumbs' })
  nextQuestion()
  say(ann, 'One', 2)
  act(bob, { type: 'peek', playerId: ann.id })
  toReveal()
  act(ann, { type: 'skip' })
  expect(see(bob)).toMatchObject({ yourHelpers: ['peek'], yourPeek: null })
})

test('with heckles off, plain lines', () => {
  act(ann, { type: 'settings', settings: { heckles: false } })
  start()
  say(ann, 'One')
  act(bob, { type: 'crumbs' })
  act(bob, { type: 'peek', playerId: ann.id })
  expect(see(ann).copiedLines[0].text).toBe('Bob looked at your answer.')
  expect(see(bob).yourPeek!.line.text).toBe(humor.helpers.peek.plain)
  expect(see(bob).yourCrumbs!.line.text).toBe(humor.helpers.crumbs.plain)
})

test('a room from before there were helpers goes on', () => {
  start()
  const saved = JSON.parse(JSON.stringify(room))
  delete saved.helpersUsed
  delete saved.round.peeks
  delete saved.round.crumbs
  for (const player of saved.players) delete player.hasHelpers
  room = upgradeRoom(saved, tools)
  expect(see(bob)).toMatchObject({ yourHelpers: null, yourPeek: null, yourCrumbs: null, peekIds: [], copiedLines: [] })
  say(ann, 'One')
  toReveal()
  expect(room.phase).toBe('reveal')
})

describe('the hint', () => {
  const hint = (answer: string, more: Partial<Question> = {}) => hintFor({ ...questions[0], answer, wrong: ['x', 'y', 'z'], ...more })

  test.each([
    ['Elephant', 'El'], ['Gold', 'G'], ['Paris', 'Pa'],
    ['The Beatles', 'Be'], ['A New Hope', 'N'], ['An Unearthly Child', 'Un'], ['The The', 'T'],
    ['1969', '1'], ['42', '4'], ['10,000', '10'], ['3.14159', '3.1'], ['$4750', '4'],
    ['"How disgusting."', 'H'], ['Émile Zola', 'Ém'], ['T-Rex', 'T'],
  ])('%s: %s', (answer, start) => expect(hint(answer)).toEqual({ start, isLastName: false }))

  test('one character: only that it is one', () => {
    for (const answer of ['7', 'A', '7 hours']) expect(hint(answer)).toEqual({ start: null, isLastName: false })
  })

  test('a person: the last name, unless it is not enough', () => {
    expect(hint('Abraham Lincoln', { person: true })).toEqual({ start: 'Li', isLastName: true })
    expect(hint('Madonna', { person: true })).toEqual({ start: 'Ma', isLastName: false })
    expect(hint('Theodore Roosevelt', { person: true, wrong: ['Franklin Roosevelt', 'b', 'c'] })).toEqual({ start: 'Th', isLastName: false })
  })

  test('for every real question: it fits, and typing it is never enough', () => {
    const typed = askedQuestions().filter((question) => question.kind === 'choice' && !needsChoices(question))
    expect(typed.length).toBeGreaterThan(4000)
    for (const question of typed) {
      const { start } = hintFor(question)
      if (start === null) continue
      const { answer, wrong, person, accept } = question
      expect(isTypedAnswerRight(start, answer, wrong, person, accept), answer).toBe(false)
      expect(answer).toContain(start)
      expect(start.match(/[\p{L}\p{N}]/gu)!.length, answer).toBeLessThanOrEqual(2)
    }
  })
})
