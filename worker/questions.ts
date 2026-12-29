// The questions live only here on the server. Never import this file from
// src/, or the answers would be shipped to every phone.

import corrections from '../data/difficulty-corrections.json'
import ratings from '../data/difficulty-ratings.json'
import data from '../data/questions.json'
import triviaApiCategories from '../data/the-trivia-api/categories.json'
import choiceOnly from '../data/the-trivia-api/choice-only.json'
import triviaApiFixes from '../data/the-trivia-api/fixes.json'
import people from '../data/the-trivia-api/people.json'
import triviaApiFile from '../data/the-trivia-api/questions.json'
import triviaApiRatings from '../data/the-trivia-api/ratings.json'
import skipped from '../data/the-trivia-api/skipped.json'
import { DIFFICULTY_RATINGS } from '../build-settings.ts'
import { checkFixes } from '../shared/checkFixes.ts'
import { checkGroups } from '../shared/groups.ts'
import { addRatings, type Corrections, type Ratings } from '../shared/ratings.ts'
import { allQuestions, convertTriviaApi, type TriviaApiData } from '../shared/triviaApi.ts'
import type { Question } from '../shared/types.ts'

// Read as text, because a typing mistake in one of these files, or no file at
// all, must not stop the game. Then it does without that file.
const files = import.meta.glob<string>('../data/{question-fixes,category-groups}.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string | undefined>

function readGood<Content>(name: string, check: (content: unknown) => { mistakes: string[]; good: Content }): Content {
  try {
    const { mistakes, good } = check(JSON.parse(files[`../data/${name}`] ?? '{}'))
    for (const mistake of mistakes) console.error(`${name}, skipped: ${mistake}`)
    return good
  } catch (error) {
    console.error(`${name} can't be read: ${(error as Error).message}`)
    return check({}).good
  }
}

const original = data as Question[]
const triviaApi = convertTriviaApi({
  file: triviaApiFile,
  categories: triviaApiCategories,
  choiceOnly,
  people,
  ratings: triviaApiRatings,
  fixes: triviaApiFixes,
  skipped,
} as unknown as TriviaApiData)
const rated = addRatings(original, ratings as Ratings, corrections as Corrections)
export const questions = allQuestions(
  original,
  DIFFICULTY_RATINGS === 'everyday' ? (ratings as Ratings) : {},
  corrections as Corrections,
  readGood('question-fixes.json', (fixes) => checkFixes(rated, fixes)),
  readGood('category-groups.json', (groups) => checkGroups([...original, ...triviaApi], groups)),
  triviaApi,
)
