import { describe, expect, test } from 'vitest'
import { checkFixes } from './checkFixes.ts'
import * as config from './config.ts'
import { prepareQuestions, type Fixes } from './fixes.ts'
import { countQuestions, listCategories, pickFinalCategory, pickQuestion } from './questions.ts'
import { addRatings, type Ratings } from './ratings.ts'
import type { Question } from './types.ts'

const make = (text: string, more: Partial<Question> = {}): Question => ({ kind: 'choice', difficulty: 'easy', category: 'Art', text, answer: 'Yes', wrong: ['a', 'b', 'c'], ...more })
const questions = [make('One?'), make('Two?'), make('Three?', { person: true }), make('Four is even.', { kind: 'truefalse', answer: 'False', wrong: ['True'] })]
const ratings: Ratings = Object.fromEntries(questions.map(({ text }) => [text, { typed: 'medium', choice: 'medium' }]))
const why = 'It was wrong'
const source = 'https://example.com/facts'

describe('fixing questions', () => {
  test('no fixes: everything stays as it is', () => {
    expect(prepareQuestions(questions, {}, {}, {}, {})).toEqual(questions)
  })

  test('a change replaces only what it names, and the original is not touched', () => {
    const before = structuredClone(questions)
    const fixes: Fixes = { 'One?': { change: { answer: 'No' }, why, source }, 'Three?': { change: { text: 'Three??', person: false }, why, source } }
    const [one, two, three] = prepareQuestions(questions, {}, {}, fixes, {})
    expect(one).toEqual({ ...questions[0], answer: 'No' })
    expect(two).toEqual(questions[1])
    expect(three).toMatchObject({ text: 'Three??', person: false })
    expect(questions).toEqual(before)
  })

  test('a changed true or false answer swaps both buttons', () => {
    expect(prepareQuestions(questions, {}, {}, { 'Four is even.': { change: { answer: 'True' }, why, source } }, {})[3]).toMatchObject({ answer: 'True', wrong: ['False'] })
  })

  test('an omitted question keeps its place, but is never asked or counted', () => {
    const list = prepareQuestions(questions, {}, {}, { 'One?': { omit: true, why }, 'Two?': { omit: true, why } }, {})
    expect(list.map((question) => question.text)).toEqual(questions.map((question) => question.text))
    const settings = { ...config.DEFAULT_SETTINGS, trueFalse: false }
    expect(countQuestions(list, settings)).toBe(1)
    expect(listCategories(list)).toEqual([{ name: 'Art', count: 2 }])
    for (let i = 0; i < 50; i++) {
      expect(pickQuestion(list, settings, { category: 'Art', difficulty: 'hard', askedThisGame: [], askedBefore: [2] }, Math.random)).toBe(2)
    }
    const allOmitted = list.map((question) => ({ ...question, isOmitted: true }))
    expect(pickFinalCategory(allOmitted, settings, [], Math.random).category).toBe('General Knowledge') // nothing found
  })

  test('ratings go by the original text, a fix can bring its own, and a correction by hand still wins', () => {
    const change = { text: 'New text?' }
    const rating = { typed: 'hard', choice: 'easy' } as const
    const fixes: Fixes = { 'One?': { change, why, source }, 'Two?': { change, why, source, rating } }
    expect(prepareQuestions(questions, ratings, {}, fixes, {}).map((question) => question.everyday?.typed)).toEqual(['medium', 'hard', 'medium', 'medium'])
    expect(prepareQuestions(questions, ratings, { 'Two?': { typed: 'easy' } }, fixes, {})[1].everyday).toEqual({ typed: 'easy', choice: 'easy' })
    expect(prepareQuestions(questions, {}, {}, fixes, {})[1].everyday).toBeUndefined()
  })
})

describe('the check', () => {
  const rated = addRatings(questions, ratings, {})
  const check = (fix: unknown, text = 'One?') => checkFixes(rated, { [text]: fix })

  test('good entries', () => {
    expect(checkFixes(rated, {})).toMatchObject({ mistakes: [], notes: [] })
    expect(check({ omit: true, why })).toMatchObject({ mistakes: [], notes: [] })
    expect(check({ change: { answer: 'No', wrong: ['x', 'y', 'z'] }, why, source, rating: { typed: 'easy', choice: 'easy' } })).toMatchObject({ mistakes: [], notes: [] })
    expect(check({ change: { answer: 'True' }, why, source }, 'Four is even.')).toMatchObject({ mistakes: [], notes: [] })
  })

  test('a question that is gone, or a missing source, is only a note', () => {
    expect(check({ omit: true, why }, 'Gone?')).toMatchObject({ mistakes: [], notes: [expect.stringContaining('Gone?')] })
    expect(check({ change: { text: 'Won?' }, why: 'Spelling' })).toMatchObject({ mistakes: [], notes: [expect.stringContaining('no source: Spelling')] })
  })

  test.each([
    ['nothing to do', { why }],
    ['both', { omit: true, change: { answer: 'No' }, why }],
    ['the other shape', { action: 'omit', reason: 'x' }],
    ['no reason', { omit: true }],
    ['an empty change', { change: {}, why, source }],
    ['an unknown field', { change: { anwser: 'No' }, why, source }],
    ['an answer among the wrong options', { change: { answer: 'A ' }, why, source }],
    ['too few options', { change: { wrong: ['x'] }, why, source }],
    ['an option twice', { change: { wrong: ['x', 'X', 'y'] }, why, source }],
    ['wrong is not a list', { change: { wrong: 'x' }, why, source }],
    ['no text left', { change: { text: ' ' }, why, source }],
    ['an unknown category', { change: { category: 'Ducks' }, why, source }],
    ['a strange source', { change: { answer: 'No' }, why, source: 'my uncle' }],
    ['a strange rating', { change: { answer: 'No' }, why, source, rating: { typed: 'easy' } }],
    ['a rating that misses typed', { change: { answer: 'No' }, why, source, rating: { choice: 'easy' } }],
    ['accepting a wrong option', { change: { accept: ['A'] }, why, source }],
    ['accept is not a list', { change: { accept: 'Yep' }, why, source }],
    ['no entry at all', 'omit'],
  ])('a mistake: %s', (_, fix) => {
    expect(check(fix).mistakes.length).toBeGreaterThan(0)
  })

  test('not an object', () => {
    expect(checkFixes(rated, []).mistakes).toHaveLength(1)
  })

  test('the game uses the good entries and skips the bad ones', () => {
    const fixes = { 'One?': { omit: true, why }, 'Two?': null, 'Three?': { change: { wrong: 'x' }, why, source } }
    expect(checkFixes(rated, fixes).good).toEqual({ 'One?': { omit: true, why } })
    expect(checkFixes(rated, 'junk').good).toEqual({})
  })
})
