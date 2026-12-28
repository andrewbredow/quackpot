// Checks our files about the questions of The Trivia API:  npm run trivia-api

import { needsChoices } from '../shared/questions.ts'
import { findTriviaApiMistakes } from '../shared/triviaApi.ts'
import { DIFFICULTIES } from '../shared/types.ts'
import { original, triviaApi, triviaApiData } from './data.ts'

const MOST_TO_SHOW = 30

const mistakes = findTriviaApiMistakes(triviaApiData, original)
if (mistakes.length > 0) {
  console.error(`data/the-trivia-api has ${mistakes.length === 1 ? 'a mistake' : `${mistakes.length} mistakes`}:`)
  for (const mistake of mistakes.slice(0, MOST_TO_SHOW)) console.error(`- ${mistake}`)
  if (mistakes.length > MOST_TO_SHOW) console.error(`...and ${mistakes.length - MOST_TO_SHOW} more`)
  process.exit(1)
}

const asked = triviaApi.filter((question) => !question.isOmitted)
const count = (mode: 'typed' | 'choice') =>
  DIFFICULTIES.map((difficulty) => `${asked.filter((question) => question.everyday?.[mode] === difficulty && (mode === 'choice' || !needsChoices(question))).length} ${difficulty}`).join(', ')
console.log(`data/the-trivia-api is fine: ${asked.length} questions, and ${triviaApi.length - asked.length} left out.`)
console.log(`Typed: ${count('typed')}. Multiple choice: ${count('choice')}.`)
console.log(`${asked.filter(needsChoices).length} are only asked as multiple choice.`)
