// Two opinions on how hard a question is. Open Trivia DB's own rating
// ("original") comes with the question. Ours ("everyday") says how hard it is
// for people around a kitchen table, and typing an answer is harder than
// picking one, so it has a rating for each.
//
// Ours are in data/difficulty-ratings.json, by the question's exact text, with
// corrections by hand in data/difficulty-corrections.json. While the first file
// is empty, the game only knows the original ratings.

import { DIFFICULTIES } from './types.ts'
import type { Difficulty, Question, Settings } from './types.ts'

/** `typed` is missing for questions that only work as multiple choice. */
export type EverydayRating = { typed?: Difficulty; choice: Difficulty }
export type Ratings = Record<string, EverydayRating>
/** A correction may change just one of the two. */
export type Corrections = Record<string, Partial<EverydayRating>>

/** Adds our ratings to the questions. A correction always wins. */
export function addRatings(questions: Question[], ratings: Ratings, corrections: Corrections): Question[] {
  if (Object.keys(ratings).length === 0) return questions
  return questions.map((question) => {
    const rating = ratings[question.text]
    return rating ? { ...question, everyday: { ...rating, ...corrections[question.text] } } : question
  })
}

// Asked for every pick, so remember the answer.
const known = new WeakMap<Question[], boolean>()

export function hasRatings(questions: Question[]): boolean {
  let result = known.get(questions)
  if (result === undefined) {
    result = questions.some((question) => question.everyday)
    known.set(questions, result)
  }
  return result
}

/** Are these settings playing with our ratings? */
export function isEveryday(questions: Question[], settings: Settings): boolean {
  return settings.ratings === 'everyday' && hasRatings(questions)
}

/** How hard this question is in a game with these settings. */
export function difficultyOf(question: Question, settings: Settings): Difficulty {
  return (settings.ratings === 'everyday' && question.everyday?.[settings.mode]) || question.difficulty
}

/** What to try when there is nothing left of a difficulty: the closest first. */
export const NEAREST: Record<Difficulty, Difficulty[]> = {
  easy: ['medium', 'hard'],
  medium: ['easy', 'hard'],
  hard: ['medium', 'easy'],
}

// Of every ten questions in a mixed game with our ratings.
const MIX: Record<Difficulty, number> = { easy: 5, medium: 4, hard: 1 }

/** How many of each a mixed game gets. What can't be split goes to the easier one. */
export function mixFor(rounds: number): Record<Difficulty, number> {
  const share = (difficulty: Difficulty) => (rounds * MIX[difficulty]) / 10
  const counts = { easy: Math.floor(share('easy')), medium: Math.floor(share('medium')), hard: Math.floor(share('hard')) }
  const byRemainder = [...DIFFICULTIES].sort((a, b) => (share(b) % 1) - (share(a) % 1)) // equal ones stay easy first
  for (let left = rounds - counts.easy - counts.medium - counts.hard; left > 0; left--) counts[byRemainder.shift()!]++
  return counts
}
