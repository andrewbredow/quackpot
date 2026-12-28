// Finds mistakes in data/question-fixes.json (npm run fixes, and before every
// build).

import { applyFix, type Fixes, type QuestionFix } from './fixes.ts'
import { isSameText } from './matching.ts'
import { needsChoices } from './questions.ts'
import { hasRatings } from './ratings.ts'
import { DIFFICULTIES, type Question } from './types.ts'

const FIELDS = ['why', 'omit', 'change', 'source', 'rating']
const QUESTION_FIELDS = ['kind', 'difficulty', 'category', 'text', 'answer', 'wrong', 'person', 'accept']

function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const isText = (value: unknown) => typeof value === 'string' && value.trim() !== ''

/**
 * `mistakes` have to be repaired. `notes` are only good to know: after a new
 * import some questions may be gone, and spelling needs no source.
 * `good` are the entries without mistakes, the only ones the game uses.
 * The questions are the original ones, with their ratings.
 */
export function checkFixes(questions: Question[], fixes: unknown): { mistakes: string[]; notes: string[]; good: Fixes } {
  const mistakes: string[] = []
  const notes: string[] = []
  const good: Fixes = {}
  if (!isObject(fixes)) return { mistakes: ['The file must look like { "Question?": { "omit": true, "why": "..." } }'], notes, good }

  const byText = new Map(questions.map((question) => [question.text, question]))
  const categories = new Set(questions.map((question) => question.category))
  const check = (text: string, fix: unknown) => {
    const wrong = (problem: string) => mistakes.push(`"${text}" ${problem}`)
    if (!isObject(fix)) {
      wrong('is not an entry like { "omit": true, "why": "..." }')
      return
    }
    for (const field of Object.keys(fix)) if (!FIELDS.includes(field)) wrong(`has "${field}", which the game doesn't use`)
    if (!isText(fix.why)) wrong('has no "why"')
    if ('omit' in fix ? fix.omit !== true || 'change' in fix : !isObject(fix.change) || Object.keys(fix.change).length === 0) {
      wrong('needs either "omit": true or a "change"')
      return
    }
    const original = byText.get(text)
    if (!original) notes.push(`"${text}" is not among the questions (any more), so it does nothing`)
    if (fix.omit) return

    if (!('source' in fix)) notes.push(`"${text}" has no source: ${fix.why}`)
    else if (!/^https?:\/\/\S+$/.test(String(fix.source))) wrong('has a source that is not a web address')
    for (const field of Object.keys(fix.change)) if (!QUESTION_FIELDS.includes(field)) wrong(`changes "${field}", which questions don't have`)
    if (original) for (const problem of findProblems(original, fix as QuestionFix, categories, hasRatings(questions))) wrong(problem)
  }
  for (const [text, fix] of Object.entries(fixes)) {
    const before = mistakes.length
    check(text, fix)
    if (mistakes.length === before) good[text] = fix
  }
  return { mistakes, notes, good }
}

/** What's wrong with the question once it has been changed. */
function findProblems(original: Question, fix: QuestionFix, categories: Set<string>, areRated: boolean): string[] {
  const fixed = applyFix(original, fix)
  const { kind, answer, wrong } = fixed
  if (kind !== 'choice' && kind !== 'truefalse') return ['would have an unknown kind']
  if (!isText(fixed.text) || !isText(answer)) return ['would have no text or no answer']
  if (!Array.isArray(wrong) || !wrong.every(isText)) return ['would have a wrong option that is empty']

  const problems: string[] = []
  if (kind === 'choice' && wrong.length !== 3) problems.push(`would have ${wrong.length} wrong options instead of 3`)
  if (kind === 'truefalse' && answer !== 'True' && answer !== 'False') problems.push('is true or false, so the answer must be "True" or "False"')
  const sameKey = (option: string) => option.trim().toLowerCase()
  if (wrong.some((option) => sameKey(option) === sameKey(answer))) problems.push(`has its answer "${answer}" among the wrong options`)
  if (new Set(wrong.map(sameKey)).size < wrong.length) problems.push('has the same wrong option twice')
  if (!categories.has(fixed.category)) problems.push(`would be in "${fixed.category}", which is not a category`)
  if (!DIFFICULTIES.includes(fixed.difficulty)) problems.push('would have an unknown difficulty')
  if (![undefined, null, true, false].includes(fixed.person)) problems.push('has a "person" that is not true or false')

  const { accept = [] } = fixed
  if (!Array.isArray(accept) || !accept.every(isText)) problems.push('has an "accept" that is not a list of answers')
  else if (accept.some((other) => wrong.some((option) => isSameText(other, option)))) problems.push('accepts one of its wrong options')

  const { rating } = fix
  if (rating !== undefined) {
    if (!isObject(rating) || !DIFFICULTIES.includes(rating.choice)) return [...problems, 'has a rating without a valid "choice"']
    if ('typed' in rating && !DIFFICULTIES.includes(rating.typed!)) problems.push('has a rating with a "typed" that is not easy, medium or hard')
    if (kind === 'truefalse' && rating.typed !== rating.choice) problems.push('is true or false, so typed and choice must be the same')
  }
  // A change can make a question fit for typing.
  if (areRated && !needsChoices(fixed) && !(rating ?? original.everyday)?.typed) problems.push('can now be typed, so it needs a rating with "typed"')
  return problems
}
