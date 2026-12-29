// Checks the difficulty ratings and your corrections:  npm run ratings

import { DIFFICULTY_RATINGS } from '../build-settings.ts'
import { findRatingMistakes } from '../shared/checkRatings.ts'
import { addRatings, hasRatings } from '../shared/ratings.ts'
import { DIFFICULTIES } from '../shared/types.ts'
import { corrections, original as questions, ratings } from './data.ts'

const MOST_TO_SHOW = 30

const mistakes = findRatingMistakes(questions, ratings, corrections)
if (mistakes.length > 0) {
  console.error(`The difficulty ratings have ${mistakes.length === 1 ? 'a mistake' : `${mistakes.length} mistakes`}:`)
  for (const mistake of mistakes.slice(0, MOST_TO_SHOW)) console.error(`- ${mistake}`)
  if (mistakes.length > MOST_TO_SHOW) console.error(`...and ${mistakes.length - MOST_TO_SHOW} more`)
  process.exit(1)
}

console.log(`The game uses ${DIFFICULTY_RATINGS === 'everyday' ? 'our own' : 'the original'} ratings, see build-settings.ts.`)
const rated = addRatings(questions, ratings, corrections)
if (!hasRatings(rated)) {
  console.log('No difficulty ratings yet, so the game uses the original ones.')
} else {
  const count = (mode: 'typed' | 'choice') =>
    DIFFICULTIES.map((difficulty) => `${rated.filter((question) => question.everyday?.[mode] === difficulty).length} ${difficulty}`).join(', ')
  console.log(`The difficulty ratings are fine, with ${Object.keys(corrections).length} corrected by hand.`)
  console.log(`Typed: ${count('typed')}. Multiple choice: ${count('choice')}.`)
}
