// Finds mistakes in the two files with difficulty ratings (npm run ratings, and
// before every build).

import { needsChoices } from './questions.ts'
import { DIFFICULTIES } from './types.ts'
import type { Question } from './types.ts'

const RATINGS = 'difficulty-ratings.json'
const CORRECTIONS = 'difficulty-corrections.json'
const MODES = ['typed', 'choice']

type Content = Record<string, Record<string, unknown> | undefined>

function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Lists everything that's wrong, naming each question. */
export function findRatingMistakes(questions: Question[], ratings: unknown, corrections: unknown): string[] {
  const mistakes: string[] = []
  const texts = new Set(questions.map((question) => question.text))

  const check = (file: string, content: unknown): Content => {
    if (!isObject(content)) {
      mistakes.push(`${file}: must look like { "Question?": { "typed": "easy", "choice": "easy" } }`)
      return {}
    }
    for (const [text, rating] of Object.entries(content)) {
      if (!texts.has(text)) mistakes.push(`${file}: there is no question "${text}"`)
      if (!isObject(rating) || Object.keys(rating).length === 0) {
        mistakes.push(`${file}: "${text}" has no "typed" or "choice"`)
        continue
      }
      for (const [mode, value] of Object.entries(rating)) {
        if (!MODES.includes(mode)) mistakes.push(`${file}: "${text}" has "${mode}", which the game doesn't use`)
        else if (!DIFFICULTIES.includes(value)) mistakes.push(`${file}: "${text}" has ${JSON.stringify(value)} for "${mode}", not easy, medium or hard`)
      }
    }
    return content
  }
  const rated = check(RATINGS, ratings)
  const corrected = check(CORRECTIONS, corrections)

  // An empty file means: no ratings yet. Otherwise every question needs one, or
  // two opinions would be mixed up in one game.
  if (Object.keys(rated).length === 0) return mistakes
  for (const question of questions) {
    const { text, kind } = question
    const rating = Object.hasOwn(rated, text) ? rated[text] : undefined
    if (!rating) {
      mistakes.push(`${RATINGS}: "${text}" has no rating`)
      continue
    }
    if (!('choice' in rating)) mistakes.push(`${RATINGS}: "${text}" has no "choice"`)
    // Questions that only work with their options are never typed.
    if (!('typed' in rating) && !needsChoices(question)) mistakes.push(`${RATINGS}: "${text}" has no "typed"`)
    const final = { ...rating, ...(Object.hasOwn(corrected, text) ? corrected[text] : {}) }
    if (kind === 'truefalse' && 'typed' in final && 'choice' in final && final.typed !== final.choice) {
      mistakes.push(`${text in corrected ? CORRECTIONS : RATINGS}: "${text}" is true or false, so typed and choice must be the same`)
    }
  }
  return mistakes
}
