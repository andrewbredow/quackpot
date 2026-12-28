// The files in data/ with questions, for the scripts.

import { existsSync, readFileSync } from 'node:fs'
import { prepareQuestions, type Fixes } from '../shared/fixes.ts'
import type { Groups } from '../shared/groups.ts'
import type { Corrections, Ratings } from '../shared/ratings.ts'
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

/** The questions as the game asks them. */
export function askedQuestions(withRatings = ratings): Question[] {
  return prepareQuestions(original, withRatings, corrections, fixes, groups).filter((question) => !question.isOmitted)
}
