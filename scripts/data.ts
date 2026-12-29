// The files in data/ with questions, for the scripts.

import { existsSync, readFileSync } from 'node:fs'
import { DIFFICULTY_RATINGS } from '../build-settings.ts'
import type { Fixes } from '../shared/fixes.ts'
import type { Groups } from '../shared/groups.ts'
import type { Corrections, Ratings } from '../shared/ratings.ts'
import { allQuestions, convertTriviaApi, type TriviaApiData } from '../shared/triviaApi.ts'
import type { Question } from '../shared/types.ts'

function read<Content>(name: string, ifMissing?: Content): Content {
  const file = new URL(`../data/${name}`, import.meta.url)
  if (ifMissing !== undefined && !existsSync(file)) return ifMissing
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    console.error(`data/${name} can't be read. Is a comma or quote missing?\n${(error as Error).message}`)
    process.exit(1)
  }
}

export const original = read<Question[]>('questions.json')
export const ratings = read<Ratings>('difficulty-ratings.json')
export const corrections = read<Corrections>('difficulty-corrections.json')
export const fixes = read<Fixes>('question-fixes.json', {})
export const groups = read<Groups>('category-groups.json', {})
export const triviaApiData: TriviaApiData = {
  file: read('the-trivia-api/questions.json'),
  categories: read('the-trivia-api/categories.json'),
  choiceOnly: read('the-trivia-api/choice-only.json'),
  people: read('the-trivia-api/people.json'),
  ratings: read('the-trivia-api/ratings.json'),
  fixes: read('the-trivia-api/fixes.json'),
  skipped: read('the-trivia-api/skipped.json'),
}
export const triviaApi = convertTriviaApi(triviaApiData)

/** The questions as the game asks them. */
export function askedQuestions(withRatings: Ratings = DIFFICULTY_RATINGS === 'everyday' ? ratings : {}): Question[] {
  return allQuestions(original, withRatings, corrections, fixes, groups, triviaApi).filter((question) => !question.isOmitted)
}
