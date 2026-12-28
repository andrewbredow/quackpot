// The questions live only here on the server. Never import this file from
// src/, or the answers would be shipped to every phone.

import corrections from '../data/difficulty-corrections.json'
import ratings from '../data/difficulty-ratings.json'
import data from '../data/questions.json'
import { checkFixes } from '../shared/checkFixes.ts'
import { prepareQuestions } from '../shared/fixes.ts'
import { checkGroups } from '../shared/groups.ts'
import { addRatings, type Corrections, type Ratings } from '../shared/ratings.ts'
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
const rated = addRatings(original, ratings as Ratings, corrections as Corrections)
export const questions = prepareQuestions(
  original,
  ratings as Ratings,
  corrections as Corrections,
  readGood('question-fixes.json', (fixes) => checkFixes(rated, fixes)),
  readGood('category-groups.json', (groups) => checkGroups(original, groups)),
)
