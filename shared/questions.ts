// Choosing which questions to ask.

import { FAMILY, FAMILY_CATEGORIES, MIXED, NOT_IN_MIXES } from './config.ts'
import { originalCategoryOf } from './groups.ts'
import { isSameText } from './matching.ts'
import { difficultyOf, hasRatings, isEveryday, NEAREST } from './ratings.ts'
import type { CategoryInfo, Difficulty, Question, Settings } from './types.ts'

const MENTIONS_OPTIONS =
  /\b(of|from|between|among) (these|those|the following|the options|the below|the choices)\b|\b(the )?following\b|\bthese (\w+ ){0,2}(is|are|was|were|options|choices)\b|\bout of these\b|\boptions\b|\bcorrect(ly)? spell|\bspelled correctly/i
const ASKS_FOR_THE_ODD_ONE_OUT = /\bNOT\b|\b[Ee][Xx][Cc][Ee][Pp][Tt]\b/
const WHICH_IS_NOT = /^(which|what|who|in .*(which|what|who))\b.*\b(not|isn't|wasn't|doesn't|didn't|never|cannot)\b/i
const LATIN_LETTER_OR_DIGIT = /[a-z0-9]/i

// Checking thousands of questions takes a few milliseconds, so do it once.
const alreadyChecked = new WeakMap<Question, boolean>()

/** Some questions make no sense, or are no fun, if you have to type the answer. */
export function needsChoices(question: Question): boolean {
  let result = alreadyChecked.get(question)
  if (result === undefined) {
    result = checkNeedsChoices(question)
    alreadyChecked.set(question, result)
  }
  return result
}

function checkNeedsChoices(question: Question): boolean {
  if (question.kind === 'truefalse') return false // always shown as two buttons
  const { text, answer, wrong } = question
  return (
    question.onlyChoice ||
    MENTIONS_OPTIONS.test(text) ||
    ASKS_FOR_THE_ODD_ONE_OUT.test(text) ||
    WHICH_IS_NOT.test(text) ||
    /of the above|none of/i.test(answer) ||
    answer.length > 32 ||
    answer.split(' ').length > 5 ||
    !LATIN_LETTER_OR_DIGIT.test(answer) ||
    // "C++" or "C#": a typed answer can't tell them apart.
    wrong.some((option) => isSameText(option, answer))
  )
}

/** Can we ask it at all, and does it suit the answer type the host picked? */
function suitsMode(question: Question, settings: Settings): boolean {
  if (question.isOmitted) return false
  if (question.kind === 'truefalse') return settings.trueFalse
  return settings.mode === 'choice' || !needsChoices(question)
}

function inCategory(question: Question, category: string): boolean {
  if (category === MIXED) return !NOT_IN_MIXES.includes(originalCategoryOf(question))
  if (category === FAMILY) return FAMILY_CATEGORIES.includes(originalCategoryOf(question))
  return question.category === category
}

export function countQuestions(questions: Question[], settings: Settings): number {
  return questions.filter(
    (question) =>
      suitsMode(question, settings) &&
      inCategory(question, settings.category) &&
      (settings.difficulty === 'mixed' || difficultyOf(question, settings) === settings.difficulty),
  ).length
}

export function listCategories(questions: Question[]): CategoryInfo[] {
  const counts = new Map<string, number>()
  for (const { category, isOmitted } of questions) if (!isOmitted) counts.set(category, (counts.get(category) ?? 0) + 1)
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name))
}

export function pickRandom<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

type Wanted = {
  category: string
  within?: string // for the final: the category of the game, which may be a mix
  difficulty: Difficulty | 'mixed'
  askedThisGame: number[] // never repeated
  askedBefore: number[] // repeated only when we run out
}

/** Picks a question and returns its position in the list. */
export function pickQuestion(questions: Question[], settings: Settings, wanted: Wanted, random: () => number): number {
  const askedThisGame = new Set(wanted.askedThisGame)
  const askedBefore = new Set(wanted.askedBefore)
  const usable = questions.map((_, id) => id).filter((id) => suitsMode(questions[id], settings) && !askedThisGame.has(id))

  const rightCategory = (id: number) => inCategory(questions[id], wanted.category) && (!wanted.within || inCategory(questions[id], wanted.within))
  const hasDifficulty = (id: number, difficulty: Wanted['difficulty']) =>
    difficulty === 'mixed' || difficultyOf(questions[id], settings) === difficulty
  const isNew = (id: number) => !askedBefore.has(id)

  // With our ratings, a category that runs dry gives the closest difficulty.
  const nearest = wanted.difficulty !== 'mixed' && hasRatings(questions) ? NEAREST[wanted.difficulty] : []

  // Small categories can run dry, so relax one wish at a time.
  const attempts = [
    ...[wanted.difficulty, ...nearest].map((difficulty) => usable.filter((id) => rightCategory(id) && hasDifficulty(id, difficulty) && isNew(id))),
    usable.filter((id) => rightCategory(id) && isNew(id)),
    usable.filter(rightCategory),
    usable.filter((id) => inCategory(questions[id], MIXED)),
    usable,
  ]
  const candidates = attempts.find((ids) => ids.length > 0)
  if (!candidates) throw new Error('There are no questions left to ask')

  // Rather a category this game hasn't had yet. Fifteen questions are more than
  // there are categories, so then rather one that came once than twice. Not in
  // the family mix: it has only four, some with too few easy questions for that.
  const times = new Map(candidates.map((id) => [questions[id].category, 0]))
  for (const id of wanted.askedThisGame) {
    const { category } = questions[id]
    if (times.has(category)) times.set(category, times.get(category)! + 1)
  }
  const fewest = Math.min(...times.values())
  const choices = fewest === 0 || wanted.category === MIXED ? candidates.filter((id) => times.get(questions[id].category) === fewest) : candidates

  // By our ratings some categories have only one or two easy questions. Giving
  // every question the same chance keeps those from coming back in every room.
  if (isEveryday(questions, settings)) return pickRandom(choices, random)

  // Otherwise the category comes first, then a question in it, so that big
  // categories don't turn up all the time.
  const category = pickRandom([...new Set(choices.map((id) => questions[id].category))], random)
  return pickRandom(choices.filter((id) => questions[id].category === category), random)
}

/** The final's category, and which difficulties the group can vote for. */
export function pickFinalCategory(
  questions: Question[],
  settings: Settings,
  askedThisGame: number[],
  random: () => number,
): { category: string; choices: Difficulty[] } {
  const asked = new Set(askedThisGame)
  // A coin flip is a poor finale, so leave true/false out of the final.
  const usable = questions.filter(
    (question, id) => !asked.has(id) && question.kind === 'choice' && suitsMode(question, settings) && inCategory(question, settings.category),
  )
  const difficultiesIn = (category: string) => {
    const found = new Set(usable.filter((question) => question.category === category).map((question) => difficultyOf(question, settings)))
    return (['easy', 'medium', 'hard'] as Difficulty[]).filter((difficulty) => found.has(difficulty))
  }

  const askedCategories = new Set(askedThisGame.map((id) => questions[id].category))
  const allowed = [...new Set(usable.map((question) => question.category))]
  const withFullVote = allowed.filter((category) => difficultiesIn(category).length === 3)
  const fresh = withFullVote.filter((category) => !askedCategories.has(category))
  const candidates = [fresh, withFullVote, allowed].find((list) => list.length > 0)
  if (!candidates) return { category: 'General Knowledge', choices: ['easy', 'medium', 'hard'] }

  const category = pickRandom(candidates, random)
  return { category, choices: difficultiesIn(category) }
}
