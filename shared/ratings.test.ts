import { beforeEach, describe, expect, test } from 'vitest'
import { findRatingMistakes } from './checkRatings.ts'
import * as config from './config.ts'
import { checkClock, createRoom, finishPhase, handleAction, join, upgradeRoom, type Tools } from './game.ts'
import { countQuestions, needsChoices, pickFinalCategory, pickQuestion } from './questions.ts'
import { addRatings, difficultyOf, hasRatings, mixFor, NEAREST, type Ratings } from './ratings.ts'
import { DIFFICULTIES, type Difficulty, type Question, type Room, type Settings } from './types.ts'
import { viewFor } from './view.ts'

// Made-up questions and ratings. Ours are the other way around from the
// original ones, so a mix-up always shows.
const CATEGORIES = ['Animals', 'Art', 'History', 'Music', 'Sports', 'Film', 'Books', 'Politics', 'Vehicles', 'Mythology', 'Geography', 'Celebrities']
const plain: Question[] = Array.from({ length: 1080 }, (_, index) => ({
  kind: index % 9 === 0 ? 'truefalse' : 'choice',
  difficulty: DIFFICULTIES[index % 3],
  category: CATEGORIES[Math.floor(index / 90)],
  text: index % 9 === 1 ? `Which of these is number ${index}?` : `Question ${index}`,
  answer: index % 9 === 0 ? 'True' : `Right ${index}`,
  wrong: index % 9 === 0 ? ['False'] : [`Wrong ${index}a`, `Wrong ${index}b`, `Wrong ${index}c`],
}))
const ratings: Ratings = Object.fromEntries(
  plain.map((question, index) => {
    const choice = DIFFICULTIES[2 - (index % 3)]
    const typed = question.kind === 'truefalse' ? choice : DIFFICULTIES[(index + 1) % 3]
    return [question.text, needsChoices(question) ? { choice } : { typed, choice }]
  }),
)
const rated = addRatings(plain, ratings, {})
const settings: Settings = { ...config.DEFAULT_SETTINGS }
const nothingAsked = { askedThisGame: [], askedBefore: [] }

let time: number
let room: Room
let tools: Tools

beforeEach(() => {
  time = 0
  tools = { questions: rated, now: () => time, random: Math.random }
})

/** Plays a game on your own and returns the difficulties it asked, the final last. */
function play(changes: Partial<Settings>, questions = rated): Difficulty[] {
  tools.questions = questions
  room = createRoom('DUCK', tools)
  const { id } = join(room, 'token-ann', 'Ann', false, tools)
  const act = (action: Parameters<typeof handleAction>[2]) => handleAction(room, id, action, tools)
  const next = () => {
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools)
  }
  // Difficulty last: picking a category can change it.
  for (const [name, value] of Object.entries(changes)) act({ type: 'settings', settings: { [name]: value } })
  act({ type: 'start' })
  const asked: Difficulty[] = []
  while (room.phase !== 'awards') {
    if (room.phase === 'question') asked.push(viewFor(room, id, time).question!.difficulty)
    if (room.phase === 'reveal') act({ type: 'next' })
    else next()
  }
  return asked
}
const countOf = (asked: Difficulty[]) => DIFFICULTIES.map((difficulty) => asked.filter((other) => other === difficulty).length)

describe('without ratings', () => {
  test('nothing changes, whatever the corrections say', () => {
    expect(addRatings(plain, {}, { [plain[0].text]: { choice: 'hard' } })).toBe(plain)
    expect(hasRatings(plain)).toBe(false)
    for (const question of plain.slice(0, 20)) expect(difficultyOf(question, settings)).toBe(question.difficulty)
    play({}, plain)
    expect(room.difficultyPlan).toBeNull()
  })
})

describe('which rating counts', () => {
  test('typed or multiple choice, by the mode being played, or else the original', () => {
    const question = rated[2]
    expect(difficultyOf(question, { ...settings, mode: 'typed' })).toBe(question.everyday!.typed)
    expect(difficultyOf(question, { ...settings, mode: 'choice' })).toBe(question.everyday!.choice)
    expect(difficultyOf(plain[2], settings)).toBe(question.difficulty)
  })

  test('a correction wins, also for just one of the two', () => {
    const [first, second] = addRatings(plain.slice(2, 4), ratings, {
      [plain[2].text]: { typed: 'hard', choice: 'hard' },
      [plain[3].text]: { typed: 'hard' },
    })
    expect(first.everyday).toEqual({ typed: 'hard', choice: 'hard' })
    expect(second.everyday).toEqual({ typed: 'hard', choice: ratings[plain[3].text].choice })
  })

  test('picking, counting and what the phones show all follow it', () => {
    for (const mode of ['typed', 'choice'] as const) {
      for (const questions of [rated, plain]) {
        for (const difficulty of DIFFICULTIES) {
          const chosen: Settings = { ...settings, mode, difficulty }
          const id = pickQuestion(questions, chosen, { category: 'mixed', difficulty, ...nothingAsked }, Math.random)
          expect(difficultyOf(questions[id], chosen)).toBe(difficulty)
          expect(countQuestions(questions, chosen)).toBeGreaterThan(0)
          expect(countOf(play({ mode, difficulty, rounds: 5 }, questions).slice(0, 5))[DIFFICULTIES.indexOf(difficulty)]).toBe(5)
        }
      }
    }
  })
})

describe('mixed games', () => {
  test('5 easy, 4 medium and 1 hard of ten, and scaled for 5 and 15', () => {
    expect(mixFor(10)).toEqual({ easy: 5, medium: 4, hard: 1 })
    expect(mixFor(5)).toEqual({ easy: 3, medium: 2, hard: 0 })
    expect(mixFor(15)).toEqual({ easy: 8, medium: 6, hard: 1 })
    for (const rounds of config.ROUNDS_CHOICES) {
      const { easy, medium, hard } = mixFor(rounds)
      expect(easy + medium + hard).toBe(rounds)
      for (const mode of ['typed', 'choice'] as const) {
        expect(countOf(play({ rounds, mode }).slice(0, rounds))).toEqual([easy, medium, hard])
      }
    }
  })

  test('in a different order every game', () => {
    const orders = new Set(Array.from({ length: 20 }, () => play({}).slice(0, 10).join()))
    expect(orders.size).toBeGreaterThan(10)
  })

  test('a skipped question is replaced by one just as hard', () => {
    play({ rounds: 5 })
    const { id } = room.players[0]
    handleAction(room, id, { type: 'start' }, tools)
    finishPhase(room, tools) // the countdown
    const { difficulty } = room.round!
    for (let i = 0; i < 10; i++) {
      while (room.phase !== 'reveal') {
        time = room.deadline! + config.GRACE_MS
        checkClock(room, tools)
      }
      handleAction(room, id, { type: 'skip' }, tools)
      expect(room.round!.difficulty).toBe(difficulty)
    }
  })

  test('with the original ratings, there is no fixed share', () => {
    const counts = new Set(Array.from({ length: 30 }, () => countOf(play({}, plain).slice(0, 10)).join()))
    expect(room.difficultyPlan).toBeNull()
    expect(counts.size).toBeGreaterThan(3)
  })
})

test('the final offers and asks the difficulties of the ratings in use', () => {
  // Easy by our ratings only, in the one category there is.
  const all = plain.filter((question) => question.kind === 'choice' && !needsChoices(question)).map((question) => ({ ...question, category: 'Art' }))
  const easy = addRatings(all, Object.fromEntries(all.map(({ text }) => [text, { typed: 'easy', choice: 'easy' }])), {})
  expect(pickFinalCategory(easy, settings, [], Math.random).choices).toEqual(['easy'])
  expect(pickFinalCategory(all, settings, [], Math.random).choices).toEqual(DIFFICULTIES)
  expect(play({ rounds: 5 }, easy).at(-1)).toBe('easy')
})

describe('when a category runs short', () => {
  const inArt = (difficulties: Difficulty[]) => {
    const list = plain.filter((question) => question.category === 'Art' && question.kind === 'choice' && !needsChoices(question))
    const some = list.slice(0, difficulties.length)
    return addRatings(some, Object.fromEntries(some.map(({ text }, index) => [text, { typed: difficulties[index], choice: difficulties[index] }])), {})
  }
  const pick = (questions: Question[], difficulty: Difficulty) =>
    difficultyOf(questions[pickQuestion(questions, settings, { category: 'Art', difficulty, ...nothingAsked }, Math.random)], settings)

  test('the nearest difficulty comes first', () => {
    expect(NEAREST).toEqual({ easy: ['medium', 'hard'], medium: ['easy', 'hard'], hard: ['medium', 'easy'] })
    for (let i = 0; i < 20; i++) {
      expect(pick(inArt(['hard', 'medium', 'hard']), 'easy')).toBe('medium')
      expect(pick(inArt(['easy', 'medium', 'easy']), 'hard')).toBe('medium')
      expect(pick(inArt(['hard', 'easy', 'hard']), 'medium')).toBe('easy')
      expect(pick(inArt(['hard', 'hard']), 'easy')).toBe('hard')
    }
  })

  test('before asking something from an earlier game again', () => {
    const questions = inArt(['easy', 'hard'])
    const id = pickQuestion(questions, settings, { category: 'Art', difficulty: 'easy', askedThisGame: [], askedBefore: [0] }, Math.random)
    expect(id).toBe(1)
  })
})

describe('the check of the two files', () => {
  const check = (change: (file: any) => void, corrections: unknown = {}) => {
    const file = structuredClone(ratings)
    change(file)
    return findRatingMistakes(plain, file, corrections)
  }
  const [bool, onlyChoice, normal] = plain

  test('fine: complete, or empty', () => {
    expect(check(() => {})).toEqual([])
    expect(findRatingMistakes(plain, {}, {})).toEqual([])
  })
  test('typed may only be missing where the question is never typed', () => {
    expect(ratings[onlyChoice.text]).not.toHaveProperty('typed')
    expect(check((file) => delete file[normal.text].typed)).toEqual([`difficulty-ratings.json: "${normal.text}" has no "typed"`])
    expect(check((file) => delete file[bool.text].typed)).toHaveLength(1)
    expect(check((file) => delete file[onlyChoice.text].choice).join()).toContain('has no "choice"')
  })
  test('unknown and missing questions, and bad values', () => {
    expect(check((file) => (file['Who?'] = { typed: 'easy', choice: 'easy' }))).toEqual(['difficulty-ratings.json: there is no question "Who?"'])
    expect(check((file) => delete file[normal.text])).toEqual([`difficulty-ratings.json: "${normal.text}" has no rating`])
    expect(check((file) => (file[normal.text].choice = 'Easy')).join()).toContain('"Easy" for "choice", not easy, medium or hard')
    expect(check((file) => (file[normal.text].note = 'x')).join()).toContain('"note"')
    expect(findRatingMistakes(plain, [], null)).toHaveLength(2)
  })
  test('true or false has one rating, also after a correction', () => {
    expect(check((file) => (file[bool.text] = { typed: 'easy', choice: 'hard' })).join()).toContain('must be the same')
    const other = DIFFICULTIES.find((difficulty) => difficulty !== ratings[bool.text].choice)!
    expect(check(() => {}, { [bool.text]: { typed: other } }).join()).toContain('difficulty-corrections.json')
    expect(check(() => {}, { [bool.text]: { typed: other, choice: other } })).toEqual([])
  })
  test('corrections are checked too, and may be few', () => {
    expect(check(() => {}, { [normal.text]: { choice: 'hard' } })).toEqual([])
    expect(check(() => {}, { 'Who?': { choice: 'hard' } })).toEqual(['difficulty-corrections.json: there is no question "Who?"'])
    expect(check(() => {}, { [normal.text]: {} }).join()).toContain('has no "typed" or "choice"')
  })
})

test('a category with one easy question does not repeat it in every new room', () => {
  // One easy question in Art, a hundred in each of the other two.
  const make = (category: string, count: number): Question[] =>
    Array.from({ length: count }, (_, index) => ({
      kind: 'choice', difficulty: 'easy', category, text: `${category} ${index}`, answer: 'Yes', wrong: ['a', 'b', 'c'], everyday: { typed: 'easy', choice: 'easy' },
    }))
  const list = [...make('Art', 1), ...make('History', 100), ...make('Music', 100)]
  const original = list.map(({ everyday: _, ...question }) => question)
  const timesArt = (questions: Question[]) => {
    const picks = Array.from({ length: 1000 }, () => pickQuestion(questions, config.DEFAULT_SETTINGS, { category: 'mixed', difficulty: 'easy', askedThisGame: [], askedBefore: [] }, Math.random))
    return picks.filter((id) => id === 0).length
  }
  expect(timesArt(list)).toBeLessThan(40) // about 5
  expect(timesArt(original)).toBeGreaterThan(250) // still a third

  // And still a new category for as long as there is one.
  const asked: number[] = []
  for (let i = 0; i < 3; i++) asked.push(pickQuestion(list, config.DEFAULT_SETTINGS, { category: 'mixed', difficulty: 'easy', askedThisGame: asked, askedBefore: [] }, Math.random))
  expect(new Set(asked.map((id) => list[id].category)).size).toBe(3)
})

test('a room that still has the old choice between ratings follows the build', () => {
  play({}, rated)
  const saved = structuredClone(room) as Room & { settings: { ratings?: string } }
  saved.settings.ratings = 'original'
  const after = upgradeRoom(saved, tools)
  expect(after.settings).not.toHaveProperty('ratings')
  expect(after.settings).toEqual(room.settings)
  // And a phone that hasn't reloaded can still send it.
  after.phase = 'lobby'
  handleAction(after, after.hostId!, { type: 'settings', settings: { ratings: 'original' } as Partial<Settings> }, tools)
  expect(after.settings).toEqual(room.settings)
})
