// Our own changes to Open Trivia DB's questions: mistakes corrected, and
// questions left out. They live in data/question-fixes.json, by the question's
// exact original text, so that data/questions.json stays a plain copy that can
// be imported again.

import { groupCategories, type Groups } from './groups.ts'
import { addRatings, type Corrections, type EverydayRating, type Ratings } from './ratings.ts'
import type { Question } from './types.ts'

export type QuestionFix = {
  why: string
  omit?: true // never ask it
  change?: Partial<Question> // only what differs
  source?: string // where the right answer comes from
  rating?: EverydayRating // if the change makes it easier or harder
}
export type Fixes = Record<string, QuestionFix>

export function applyFix(question: Question, { omit, change }: QuestionFix): Question {
  // Rooms remember questions by their place in the list, so an omitted one stays in it.
  if (omit) return { ...question, isOmitted: true }
  const fixed = { ...question, ...change }
  if (fixed.kind === 'truefalse') fixed.wrong = [fixed.answer === 'True' ? 'False' : 'True']
  return fixed
}

/** The questions as the game asks them: with our fixes, ratings and bigger categories. */
export function prepareQuestions(original: Question[], ratings: Ratings, corrections: Corrections, fixes: Fixes, groups: Groups): Question[] {
  // Without ratings there is nothing to change about them.
  const newRatings = Object.keys(ratings).length === 0 ? [] : Object.entries(fixes).flatMap(([text, { rating }]) => (rating ? [[text, rating] as const] : []))
  // Ratings go by the original text, so they come first.
  const rated = addRatings(original, { ...ratings, ...Object.fromEntries(newRatings) }, corrections)
  const fixed = rated.map((question) => (Object.hasOwn(fixes, question.text) ? applyFix(question, fixes[question.text]) : question))
  return groupCategories(fixed, groups)
}
