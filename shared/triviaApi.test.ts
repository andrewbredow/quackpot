import { describe, expect, test } from 'vitest'
import { askedQuestions, original, triviaApi, triviaApiData } from '../scripts/data.ts'
import { DEFAULT_SETTINGS, FAMILY, FAMILY_CATEGORIES, MIXED, ROUNDS_CHOICES } from './config.ts'
import { originalCategoryOf } from './groups.ts'
import { countTypos } from './matching.ts'
import { countQuestions, listCategories, needsChoices, pickFinalCategory, pickQuestion } from './questions.ts'
import { convertTriviaApi, findTriviaApiMistakes, type TriviaApiData } from './triviaApi.ts'
import type { Settings } from './types.ts'

const all = askedQuestions()
const asked = triviaApi.filter((question) => !question.isOmitted)
const choiceOnlyTexts = new Set(triviaApiData.file.questions.filter(({ id }) => id in triviaApiData.choiceOnly).map(({ question }) => question.text.trim()))

describe('the files', () => {
  test('have no mistakes, and say where the questions come from', () => {
    expect(findTriviaApiMistakes(triviaApiData, original)).toEqual([])
    expect(triviaApiData.file).toMatchObject({ source: 'The Trivia API', license: 'CC BY-NC 4.0' })
  })

  test('every typed question accepts its answers and none of its wrong options', () => {
    for (const { text, answer, wrong, person, accept = [] } of asked.filter((question) => !needsChoices(question))) {
      for (const right of [answer, ...accept]) expect(countTypos(right, answer, wrong, person, accept), `${text} ${right}`).not.toBeNull()
      for (const option of wrong) expect(countTypos(option, answer, wrong, person, accept), `${text} ${option}`).toBeNull()
    }
  })

  test('what is left out keeps its place but is never asked', () => {
    expect(triviaApi).toHaveLength(triviaApiData.file.questions.length)
    const skipped = new Set(Object.values(triviaApiData.skipped).map(({ question }) => question))
    const old = new Set(original.map(({ text }) => text))
    for (const { text } of all) if (skipped.has(text) && !old.has(text)) expect(asked.some((question) => question.text === text), text).toBe(true)
    expect(asked).toHaveLength(triviaApi.length - Object.keys(triviaApiData.skipped).length)
  })
})

describe('in the game', () => {
  test('they come after the first source, with Food & Drink as a category', () => {
    const names = listCategories(all).map(({ name }) => name)
    expect(names).toContain('Food & Drink')
    expect(names).not.toContain('film_and_tv')
    expect(all.slice(-asked.length).map(({ text }) => text)).toEqual(asked.map(({ text }) => text))
  })

  test('Food & Drink lasts for the longest game, also typed', () => {
    for (const mode of ['typed', 'choice'] as const) {
      expect(countQuestions(all, { ...DEFAULT_SETTINGS, category: 'Food & Drink', mode })).toBeGreaterThan(Math.max(...ROUNDS_CHOICES) + 1)
    }
  })

  test('a typed game never asks one that is only multiple choice', () => {
    expect(choiceOnlyTexts.size).toBeGreaterThan(100)
    for (const category of ['Food & Drink', 'Movies, TV & Celebrities', 'Music', MIXED]) {
      const settings: Settings = { ...DEFAULT_SETTINGS, category, mode: 'typed' }
      const askedThisGame: number[] = []
      // Until it has asked everything it can, and starts on other categories.
      for (let i = 0; i < 250; i++) {
        const id = pickQuestion(all, settings, { category, difficulty: 'mixed', askedThisGame, askedBefore: [] }, Math.random)
        expect(choiceOnlyTexts.has(all[id].text), all[id].text).toBe(false)
        askedThisGame.push(id)
      }
      const final = pickFinalCategory(all, settings, askedThisGame, Math.random)
      const id = pickQuestion(all, settings, { category: final.category, within: category, difficulty: 'easy', askedThisGame, askedBefore: [] }, Math.random)
      expect(choiceOnlyTexts.has(all[id].text)).toBe(false)
    }
  })

  test('Food & Drink is part of everything, but not of the family mix', () => {
    const food = asked.filter((question) => question.category === 'Food & Drink')
    expect(countQuestions(food, { ...DEFAULT_SETTINGS, category: MIXED, mode: 'choice' })).toBe(food.length)
    expect(countQuestions(food, { ...DEFAULT_SETTINGS, category: FAMILY, mode: 'choice' })).toBe(0)
    for (const question of all) if (countQuestions([question], { ...DEFAULT_SETTINGS, category: FAMILY, mode: 'choice' })) expect(FAMILY_CATEGORIES).toContain(originalCategoryOf(question))
  })

  test('without our ratings, they have only the original ones too', () => {
    expect(askedQuestions({}).some((question) => question.everyday)).toBe(false)
    expect(asked.every((question) => question.everyday)).toBe(true)
  })
})

describe('the check', () => {
  const check = (change: (data: TriviaApiData) => void) => {
    const data = structuredClone(triviaApiData)
    change(data)
    return { mistakes: findTriviaApiMistakes(data, original), questions: convertTriviaApi(data) }
  }
  const index = triviaApi.findIndex((question) => !question.isOmitted && !needsChoices(question) && !question.accept)
  const { id } = triviaApiData.file.questions[index]

  test('a new question without a rating is named, and not asked', () => {
    const { mistakes, questions } = check((data) => delete data.ratings[id])
    expect(mistakes.join()).toContain('has no rating')
    expect(questions[index].isOmitted).toBe(true)
  })

  test('typed ratings, repeats, unknown ids and missing reasons', () => {
    expect(check((data) => delete data.ratings[id].typed).mistakes.join()).toContain('no valid "typed"')
    expect(check((data) => (data.file.questions[index].question.text = original[0].text)).mistakes.join()).toContain('in the game twice')
    expect(check((data) => (data.people.nobody = 'Nobody')).mistakes).toEqual(['people.json: there is no question nobody'])
    expect(check((data) => (data.skipped[id] = { question: '', why: '' })).mistakes.join()).toContain('has no "why"')
  })
})
