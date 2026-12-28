// Checks the difficulty ratings and your corrections:  npm run ratings

import { readFileSync } from 'node:fs'
import { findRatingMistakes } from '../shared/checkRatings.ts'
import { addRatings, hasRatings, type Corrections, type Ratings } from '../shared/ratings.ts'
import { DIFFICULTIES, type Question } from '../shared/types.ts'

const MOST_TO_SHOW = 30

function read<Content>(name: string): Content {
  try {
    return JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'))
  } catch (error) {
    console.error(`data/${name} can't be read. Is a comma or quote missing?\n${(error as Error).message}`)
    process.exit(1)
  }
}

const questions = read<Question[]>('questions.json')
const ratings = read<Ratings>('difficulty-ratings.json')
const corrections = read<Corrections>('difficulty-corrections.json')

const mistakes = findRatingMistakes(questions, ratings, corrections)
if (mistakes.length > 0) {
  console.error(`The difficulty ratings have ${mistakes.length === 1 ? 'a mistake' : `${mistakes.length} mistakes`}:`)
  for (const mistake of mistakes.slice(0, MOST_TO_SHOW)) console.error(`- ${mistake}`)
  if (mistakes.length > MOST_TO_SHOW) console.error(`...and ${mistakes.length - MOST_TO_SHOW} more`)
  process.exit(1)
}

const rated = addRatings(questions, ratings, corrections)
if (!hasRatings(rated)) {
  console.log('No difficulty ratings yet, so the game uses the original ones.')
} else {
  const count = (mode: 'typed' | 'choice') =>
    DIFFICULTIES.map((difficulty) => `${rated.filter((question) => question.everyday?.[mode] === difficulty).length} ${difficulty}`).join(', ')
  console.log(`The difficulty ratings are fine, with ${Object.keys(corrections).length} corrected by hand.`)
  console.log(`Typed: ${count('typed')}. Multiple choice: ${count('choice')}.`)
}
