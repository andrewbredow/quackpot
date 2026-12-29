// The questions from The Trivia API (https://the-trivia-api.com), our second
// source next to Open Trivia DB. They have a license of their own, CC BY-NC 4.0,
// so everything about them stays apart, in data/the-trivia-api/:
//
//   questions.json    the questions exactly as they came, never changed by hand
//   categories.json   which category of ours each one is in
//   choice-only.json  those that make no sense without their options
//   people.json       those whose answer is a person, so a last name is enough
//   ratings.json      how hard they are, typed and multiple choice
//   fixes.json        corrections, and other typed answers that are just as right
//   skipped.json      those we leave out, and why
//
// All of these go by the question's id.

import { applyFix, prepareQuestions, type Fixes, type QuestionFix } from './fixes.ts'
import { groupCategories, type Groups } from './groups.ts'
import { isSameText } from './matching.ts'
import { needsChoices } from './questions.ts'
import { hasRatings, type Corrections, type EverydayRating, type Ratings } from './ratings.ts'
import { DIFFICULTIES, type Difficulty, type Question } from './types.ts'

/** A question as The Trivia API gives it, with only the fields we use. */
export type TriviaApiQuestion = {
  id: string
  type: string
  category: string
  difficulty: Difficulty
  question: { text: string }
  correctAnswer: string
  incorrectAnswers: string[]
  tags: string[]
}
export type TriviaApiFile = {
  source: string
  url: string
  license: string
  licenseUrl: string
  fetched: { date: string; count: number }[]
  questions: TriviaApiQuestion[]
}

/** `question` in these files is only there to read: it says which one an id is. */
export type TriviaApiData = {
  file: TriviaApiFile
  categories: { categories: Record<string, string>; questions: Record<string, string> }
  choiceOnly: Record<string, string>
  people: Record<string, string>
  ratings: Record<string, EverydayRating & { question: string }>
  fixes: Record<string, QuestionFix & { question: string }>
  skipped: Record<string, { question: string; why: string; sameAs?: string }>
}

function has<Value>(record: Record<string, Value>, id: string): boolean {
  return Object.hasOwn(record, id)
}

/** In the form the game uses. The ones we leave out keep their place in the list. */
export function convertTriviaApi({ file, categories, choiceOnly, people, ratings, fixes, skipped }: TriviaApiData): Question[] {
  return file.questions.map((raw) => {
    const { id } = raw
    const category = categories.questions[id] ?? categories.categories[raw.category]
    const rating = ratings[id]
    const question: Question = {
      kind: 'choice',
      difficulty: raw.difficulty ?? rating?.choice ?? 'medium',
      category: category ?? raw.category,
      text: raw.question.text.trim(),
      answer: raw.correctAnswer.trim(),
      wrong: raw.incorrectAnswers.map((option) => option.trim()),
      ...(has(people, id) && { person: true }),
      ...(has(choiceOnly, id) && { onlyChoice: true }),
      ...(rating && { everyday: { ...(rating.typed && { typed: rating.typed }), choice: rating.choice } }),
    }
    // Nobody has looked at a question without a rating yet, so don't ask it.
    if (has(skipped, id) || !rating || !category) return { ...question, isOmitted: true }
    return has(fixes, id) ? applyFix(question, fixes[id]) : question
  })
}

/**
 * All questions of the game. Those of The Trivia API come last, because rooms
 * remember questions by their place in the list.
 */
export function allQuestions(original: Question[], ratings: Ratings, corrections: Corrections, fixes: Fixes, groups: Groups, triviaApi: Question[]): Question[] {
  const first = prepareQuestions(original, ratings, corrections, fixes, groups)
  // One game never mixes our ratings with the original ones.
  const second = hasRatings(first) ? triviaApi : triviaApi.map(({ everyday: _, ...question }) => question)
  return [...first, ...groupCategories(second, groups)]
}

/** Everything that's wrong in the files, naming each question. */
export function findTriviaApiMistakes(data: TriviaApiData, original: Question[]): string[] {
  const { file, categories, choiceOnly, people, ratings, fixes, skipped } = data
  const mistakes: string[] = []
  const converted = new Map(convertTriviaApi(data).map((question, index) => [file.questions[index].id, question]))
  if (converted.size < file.questions.length) mistakes.push('questions.json: has the same id twice')

  const byId = { 'categories.json': categories.questions, 'choice-only.json': choiceOnly, 'people.json': people, 'ratings.json': ratings, 'fixes.json': fixes, 'skipped.json': skipped }
  for (const [name, content] of Object.entries(byId)) {
    for (const id of Object.keys(content)) if (!converted.has(id)) mistakes.push(`${name}: there is no question ${id}`)
  }

  const oldTexts = new Set(original.map(({ text }) => text))
  const newTexts = new Set(file.questions.map(({ question }) => question.text.trim()))
  for (const [id, { why, sameAs }] of Object.entries(skipped)) {
    if (!why?.trim()) mistakes.push(`skipped.json: ${id} has no "why"`)
    if (sameAs !== undefined && !oldTexts.has(sameAs) && !newTexts.has(sameAs)) mistakes.push(`skipped.json: ${id} is the same as "${sameAs}", but there is no such question`)
  }

  const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const seen = new Set(original.map(({ text }) => key(text)))
  for (const raw of file.questions) {
    const { id } = raw
    if (has(skipped, id)) continue
    const question = converted.get(id)!
    const wrong = (problem: string) => mistakes.push(`"${question.text}" (${id}) ${problem}`)
    if (raw.type !== 'text_choice') wrong('is not a question with four options')
    if (!categories.questions[id] && !categories.categories[raw.category]) wrong(`has no category in categories.json`)
    if (seen.has(key(question.text))) wrong('is in the game twice; leave one out in skipped.json')
    seen.add(key(question.text))

    const rating = ratings[id]
    if (!rating) wrong('has no rating in ratings.json')
    else {
      if (!DIFFICULTIES.includes(rating.choice)) wrong('has no valid "choice" in ratings.json')
      if (rating.typed ? !DIFFICULTIES.includes(rating.typed) : !needsChoices(question)) wrong('has no valid "typed" in ratings.json')
    }
    if (has(fixes, id) && (!fixes[id].why?.trim() || !fixes[id].change)) wrong('needs a "change" and a "why" in fixes.json')
    const { answer, accept = [] } = question
    if (question.wrong.length !== 3 || [answer, ...question.wrong].some((option) => !option)) wrong('needs an answer and three wrong options')
    if (question.wrong.includes(answer)) wrong('has its answer among the wrong options')
    if (accept.some((other) => question.wrong.some((option) => isSameText(other, option)))) wrong('accepts one of its wrong options')
  }
  return mistakes
}
