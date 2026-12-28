import { describe, expect, test } from 'vitest'
import * as config from './config.ts'
import { prepareQuestions } from './fixes.ts'
import { createRoom, currentScore, finishPhase, handleAction, join, upgradeRoom, type Tools } from './game.ts'
import { checkGroups, currentCategory, type Groups } from './groups.ts'
import { countQuestions, listCategories, pickFinalCategory, pickQuestion } from './questions.ts'
import { DIFFICULTIES, type Question, type Room } from './types.ts'
import { viewFor } from './view.ts'

// Thirty questions in each, ten for each difficulty.
const make = (...categories: string[]): Question[] =>
  categories.flatMap((category) =>
    Array.from({ length: 30 }, (_, index) => ({
      kind: 'choice', difficulty: DIFFICULTIES[index % 3], category, text: `${category} ${index}`, answer: `Right ${category} ${index}`, wrong: ['a', 'b', 'c'],
    })),
  )
const original = make('Cartoon & Animations', 'Comics', 'Animals', 'Geography', 'General Knowledge', 'Film', 'Television', 'Video Games')
const groups: Groups = { 'Cartoons & Comics': ['Cartoon & Animations', 'Comics'], 'Movies & TV': ['Film', 'Television'] }
const questions = prepareQuestions(original, {}, {}, {}, groups)
const tools: Tools = { questions, now: () => 0, random: Math.random }

describe('combining categories', () => {
  test('only the name changes, and the original data does not', () => {
    const before = JSON.stringify(original)
    expect(listCategories(questions).map(({ name, count }) => `${name} ${count}`)).toEqual([
      'Animals 30', 'Cartoons & Comics 60', 'General Knowledge 30', 'Geography 30', 'Movies & TV 60', 'Video Games 30',
    ])
    expect(questions.map(({ text }) => text)).toEqual(original.map(({ text }) => text))
    expect(JSON.stringify(original)).toBe(before)
    expect(prepareQuestions(original, {}, {}, {}, {})).toEqual(original)
  })

  test('the mixes hold the same questions as without groups', () => {
    for (const category of [config.MIXED, config.FAMILY]) {
      const inMix = (list: Question[]) => list.filter((question) => countQuestions([question], { ...config.DEFAULT_SETTINGS, category })).map(({ text }) => text)
      expect(inMix(questions)).toEqual(inMix(original))
    }
  })

  test('the final of the family mix never takes the other half of a group', () => {
    const settings = { ...config.DEFAULT_SETTINGS, category: config.FAMILY }
    // Everything else has been asked, so the final has to be about cartoons.
    const askedThisGame = original.map((_, id) => id).filter((id) => !original[id].category.startsWith('Car') && original[id].category !== 'Comics')
    const final = pickFinalCategory(questions, settings, askedThisGame, Math.random)
    expect(final).toEqual({ category: 'Cartoons & Comics', choices: DIFFICULTIES })
    for (let i = 0; i < 100; i++) {
      const id = pickQuestion(questions, settings, { category: final.category, within: settings.category, difficulty: 'hard', askedThisGame, askedBefore: [] }, Math.random)
      expect(original[id].category).toBe('Cartoon & Animations')
    }
  })

  test('a whole family game stays in the family, with the final', () => {
    for (let game = 0; game < 10; game++) {
      const room = createRoom('DUCK', tools)
      const ann = join(room, 'token-ann', 'Ann', false, tools)
      handleAction(room, ann.id, { type: 'settings', settings: { category: config.FAMILY } }, tools)
      handleAction(room, ann.id, { type: 'start' }, tools)
      while (room.phase !== 'awards') {
        if (room.phase === 'question') expect(config.FAMILY_CATEGORIES).toContain(original[room.round!.questionId].category)
        if (room.phase === 'reveal') handleAction(room, ann.id, { type: 'next' }, tools)
        else finishPhase(room, tools)
      }
    }
  })

  test('with more questions than categories, none comes a third time before all came twice', () => {
    const settings = config.DEFAULT_SETTINGS
    for (let game = 0; game < 50; game++) {
      const asked: number[] = []
      for (let i = 0; i < 10; i++) asked.push(pickQuestion(questions, settings, { category: config.MIXED, difficulty: 'mixed', askedThisGame: asked, askedBefore: [] }, Math.random))
      const names = asked.map((id) => questions[id].category)
      expect(new Set(names.slice(0, 5)).size).toBe(5)
      expect(new Set(names.slice(5)).size).toBe(5)
    }
  })
})

describe('old names', () => {
  test('lead to the category they are part of now', () => {
    expect(currentCategory(questions, 'Comics')).toBe('Cartoons & Comics')
    expect(currentCategory(questions, 'Cartoons & Comics')).toBe('Cartoons & Comics')
    expect(currentCategory(questions, 'Animals')).toBe('Animals')
    expect(currentCategory(questions, 'family')).toBe('family')
    for (const junk of ['Ducks', '', undefined, null, 5, 'constructor']) expect(currentCategory(questions, junk)).toBeNull()
  })

  test('a phone that still has the old list can pick from it', () => {
    const room = createRoom('DUCK', tools)
    const ann = join(room, 'token-ann', 'Ann', false, tools)
    handleAction(room, ann.id, { type: 'settings', settings: { category: 'Television' } }, tools)
    expect(room.settings.category).toBe('Movies & TV')
    expect(room.questionCount).toBe(60)
  })

  test('a room in the middle of a game, or its final, goes on', () => {
    const oldTools = { ...tools, questions: original }
    const play = (until: Room['phase']) => {
      const room = createRoom('DUCK', oldTools)
      const ann = join(room, 'token-ann', 'Ann', false, oldTools)
      handleAction(room, ann.id, { type: 'settings', settings: { category: 'Film', mode: 'choice', rounds: 5 } }, oldTools)
      handleAction(room, ann.id, { type: 'start' }, oldTools)
      for (let i = 0; i < 100 && (room.phase !== until || (until === 'question' && room.round!.number < 3)); i++) {
        if (room.phase === 'question') handleAction(room, ann.id, { type: 'answer', answer: room.round!.question.answer, wager: 1 }, oldTools)
        if (room.phase === 'reveal') handleAction(room, ann.id, { type: 'next' }, oldTools)
        else finishPhase(room, oldTools)
      }
      return { room, ann }
    }
    for (const phase of ['question', 'vote', 'finalWager'] as const) {
      const { room, ann } = play(phase)
      const saved = JSON.parse(JSON.stringify(room)) as Room
      const after = upgradeRoom(saved, tools)
      expect(after.settings.category).toBe('Movies & TV')
      expect(new Set(after.history.flat().map((record) => record.category))).toEqual(new Set(['Movies & TV']))
      expect(currentScore(after, ann.id)).toBe(currentScore(room, ann.id))
      const view = viewFor(after, ann.id, 0)
      if (phase === 'question') expect(view.question).toMatchObject({ category: 'Movies & TV', text: room.round!.question.text })
      else expect(view.final!.category).toBe('Movies & TV')
      while (after.phase !== 'awards') {
        if (after.phase === 'reveal') handleAction(after, ann.id, { type: 'next' }, tools)
        else finishPhase(after, tools)
        if (after.phase === 'question') expect(after.round!.question.category).toBe('Movies & TV')
      }
    }
  })
})

describe('the check', () => {
  test('a good file, and a category that is gone', () => {
    expect(checkGroups(original, groups)).toEqual({ mistakes: [], notes: [], good: groups })
    const withGone = { Pond: ['Comics', 'Ducks'] }
    expect(checkGroups(original, withGone)).toMatchObject({ mistakes: [], notes: [expect.stringContaining('Ducks')], good: withGone })
  })

  test.each([
    ['not a list', { Pond: 'Comics' }],
    ['an empty list', { Pond: [] }],
    ['twice in a group', { Pond: ['Comics'], Lake: ['Comics', 'Film'] }],
    ['the name of another category', { Animals: ['Comics'] }],
    ['a name the game uses itself', { mixed: ['Comics'] }],
    ['not an object', ['Comics']],
  ])('a mistake: %s', (_, file) => {
    const { mistakes, good } = checkGroups(original, file)
    expect(mistakes.length).toBeGreaterThan(0)
    expect(Object.keys(good).length).toBeLessThan(Object.keys(file).length)
  })
})
