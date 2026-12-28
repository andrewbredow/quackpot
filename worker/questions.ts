// The questions live only here on the server. Never import this file from
// src/, or the answers would be shipped to every phone.

import corrections from '../data/difficulty-corrections.json'
import ratings from '../data/difficulty-ratings.json'
import data from '../data/questions.json'
import { checkFixes } from '../shared/checkFixes.ts'
import { prepareQuestions } from '../shared/fixes.ts'
import { addRatings, type Corrections, type Ratings } from '../shared/ratings.ts'
import type { Question } from '../shared/types.ts'

// Read as text, because a typing mistake in this file, or no file at all, must
// not stop the game. Then the questions are asked as they came.
const [fixesText] = Object.values(import.meta.glob<string>('../data/question-fixes.json', { query: '?raw', import: 'default', eager: true })) as (string | undefined)[]

function readFixes(original: Question[]) {
  try {
    const { mistakes, good } = checkFixes(original, JSON.parse(fixesText ?? '{}'))
    for (const mistake of mistakes) console.error(`question-fixes.json, skipped: ${mistake}`)
    return good
  } catch (error) {
    console.error(`question-fixes.json can't be read: ${(error as Error).message}`)
    return {}
  }
}

const original = data as Question[]
export const questions = prepareQuestions(
  original,
  ratings as Ratings,
  corrections as Corrections,
  readFixes(addRatings(original, ratings as Ratings, corrections as Corrections)),
)
