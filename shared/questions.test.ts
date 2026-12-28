import { describe, expect, test } from 'vitest'
import data from '../data/questions.json' with { type: 'json' }
import { DEFAULT_SETTINGS, NOT_IN_MIXES, ROUNDS_CHOICES, FAMILY, FAMILY_CATEGORIES } from './config.ts'
import { lastNamesOf } from './lastNames.ts'
import { isTypedAnswerRight } from './matching.ts'
import { countQuestions, listCategories, needsChoices, pickFinalCategory, pickQuestion } from './questions.ts'
import type { Question } from './types.ts'

const questions = data as Question[]
const nothingAsked = { askedThisGame: [], askedBefore: [] }

test('no question is in the file twice', () => {
  expect(new Set(questions.map((question) => question.text.toLowerCase())).size).toBe(questions.length)
})

test('the question file is clean', () => {
  expect(questions.length).toBeGreaterThan(5000)
  for (const question of questions) {
    const words = [question.text, question.answer, question.category, ...question.wrong].join(' ')
    expect(words).not.toMatch(/&#?\w+;/)
    expect(question.wrong).toHaveLength(question.kind === 'choice' ? 3 : 1)
    expect(question.wrong).not.toContain(question.answer)
  }
})

test('every question accepts its own answer and none of its wrong options', () => {
  for (const { text, answer, wrong } of questions) {
    expect(isTypedAnswerRight(answer, answer, wrong), text).toBe(true)
  }
  const wronglyAccepted = questions.filter(
    (question) => !needsChoices(question) && question.wrong.some((option) => isTypedAnswerRight(option, question.answer, question.wrong, question.person)),
  )
  expect(wronglyAccepted.map((question) => [question.text, question.answer, question.wrong])).toEqual([])
})

test('last names count for people, not for places, bands, clubs or things', () => {
  const isPerson = (answer: string) => questions.filter((question) => question.answer === answer).some((question) => question.person)
  for (const name of ['Vincent van Gogh', 'Charles Dickens', 'Theresa May', 'Yuri Gagarin', 'Lewis Hamilton', 'Jonas Salk', 'Fred Flintstone', 'Joe DiMaggio', 'Mao Zedong']) {
    expect(isPerson(name), name).toBe(true)
  }
  for (const name of ['Indian Ocean', 'New Zealand', 'Manchester United', 'Pet Shop Boys', 'Black Sabbath', 'United Kingdom', 'Boston Bruins', 'Richard III']) {
    expect(questions.some((question) => question.answer === name), name).toBe(true)
    expect(isPerson(name), name).toBe(false)
  }
})

test('a last name that is already in the question is not enough', () => {
  for (const { text, answer, person } of questions) {
    if (person) expect(text.split(/[^\p{L}'’-]+/u), text).not.toContain(lastNamesOf(answer).at(-1))
  }
})

test('"Mao" and "DiMaggio" are right for the real questions', () => {
  for (const [guess, name] of [['Mao', 'Mao Zedong'], ['DiMaggio', 'Joe DiMaggio']]) {
    const asked = questions.filter((question) => question.answer === name)
    expect(asked.length).toBeGreaterThan(0)
    for (const { answer, wrong, person } of asked) expect(isTypedAnswerRight(guess, answer, wrong, person)).toBe(true)
  }
})

test('typed games leave out questions that need their options', () => {
  const make = (text: string, answer = 'Duck'): Question => ({
    kind: 'choice', difficulty: 'easy', category: 'Animals', text, answer, wrong: ['a', 'b', 'c'],
  })
  expect(needsChoices(make('Which of these is a bird?'))).toBe(true)
  expect(needsChoices(make('Which one of the following is a bird?'))).toBe(true)
  expect(needsChoices(make('Which animal is NOT a mammal?'))).toBe(true)
  expect(needsChoices(make('Which animal does not fly?'))).toBe(true)
  expect(needsChoices(make('What bird says quack?'))).toBe(false)
  expect(needsChoices(make('What bird says quack?', 'All of the above'))).toBe(true)
})

test('with mixed difficulty, every category lasts for the longest game', () => {
  const needed = Math.max(...ROUNDS_CHOICES) + 1
  for (const { name } of listCategories(questions)) {
    for (const mode of ['typed', 'choice'] as const) {
      const settings = { ...DEFAULT_SETTINGS, category: name, mode, trueFalse: false }
      expect(countQuestions(questions, settings), `${name}, ${mode}`).toBeGreaterThanOrEqual(needed)
    }
  }
})

test('all settings have questions to ask', () => {
  for (const { name } of listCategories(questions)) {
    expect(countQuestions(questions, { ...DEFAULT_SETTINGS, category: name }), name).toBeGreaterThan(11)
  }
})

test('mixed games do not favor big categories', () => {
  const picked = Array.from({ length: 2400 }, () =>
    questions[pickQuestion(questions, DEFAULT_SETTINGS, { category: 'mixed', difficulty: 'mixed', ...nothingAsked }, Math.random)].category,
  )
  const videoGames = picked.filter((category) => category === 'Video Games').length
  expect(videoGames).toBeLessThan(200) // about 100 expected; by size it would be 500
})

test('the family mix has plenty of questions at every difficulty', () => {
  for (const mode of ['typed', 'choice'] as const) {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const settings = { ...DEFAULT_SETTINGS, category: FAMILY, mode, difficulty, trueFalse: false }
      expect(countQuestions(questions, settings), `${mode} ${difficulty}`).toBeGreaterThan(50) // over four games
    }
  }
})

test('the family preset stays in its categories', () => {
  for (let i = 0; i < 200; i++) {
    const id = pickQuestion(questions, DEFAULT_SETTINGS, { category: FAMILY, difficulty: 'easy', ...nothingAsked }, Math.random)
    expect(FAMILY_CATEGORIES).toContain(questions[id].category)
    expect(questions[id].difficulty).toBe('easy')
  }
})

test('a category that runs dry falls back instead of repeating in one game', () => {
  const small = questions.filter((question) => question.category === 'Gadgets')
  const asked: number[] = []
  for (let i = 0; i < 11; i++) {
    asked.push(pickQuestion(small, DEFAULT_SETTINGS, { category: 'Gadgets', difficulty: 'hard', askedThisGame: asked, askedBefore: [] }, Math.random))
  }
  expect(new Set(asked).size).toBe(11)
})

describe('no video games or anime in the mixes', () => {
  const isLeftOut = (id: number) => NOT_IN_MIXES.includes(questions[id].category)
  const names = listCategories(questions).map(({ name }) => name)

  test('both exist, can be picked by themselves, and are in neither mix', () => {
    for (const name of NOT_IN_MIXES) {
      expect(names).toContain(name)
      expect(FAMILY_CATEGORIES).not.toContain(name)
      const id = pickQuestion(questions, DEFAULT_SETTINGS, { category: name, difficulty: 'mixed', ...nothingAsked }, Math.random)
      expect(questions[id].category).toBe(name)
    }
  })

  test('not among the questions, nor as the category of the final', () => {
    for (const category of ['mixed', FAMILY]) {
      const settings = { ...DEFAULT_SETTINGS, category }
      for (let i = 0; i < 300; i++) {
        const id = pickQuestion(questions, settings, { category, difficulty: 'mixed', ...nothingAsked }, Math.random)
        expect(isLeftOut(id)).toBe(false)
        expect(NOT_IN_MIXES).not.toContain(pickFinalCategory(questions, settings, [], Math.random).category)
      }
    }
  })

  test('not even when a mix or a small category has run out', () => {
    const inMix = questions.map((_, id) => id).filter((id) => !isLeftOut(id))
    const askedThisGame = inMix.slice(5) // only five are left
    for (const category of ['mixed', FAMILY, 'Gadgets']) {
      const id = pickQuestion(questions, { ...DEFAULT_SETTINGS, mode: 'choice', category }, { category, difficulty: 'hard', askedThisGame, askedBefore: [] }, Math.random)
      expect(isLeftOut(id), category).toBe(false)
    }
  })
})
