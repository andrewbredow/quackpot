// Checks our corrections of the questions:  npm run fixes

import { checkFixes } from '../shared/checkFixes.ts'
import { addRatings } from '../shared/ratings.ts'
import { corrections, fixes, original, ratings } from './data.ts'

const { mistakes, notes } = checkFixes(addRatings(original, ratings, corrections), fixes)
if (notes.length > 0) {
  console.log('Good to know:')
  for (const note of notes) console.log(`- ${note}`)
}
if (mistakes.length > 0) {
  console.error(`data/question-fixes.json has ${mistakes.length === 1 ? 'a mistake' : `${mistakes.length} mistakes`}:`)
  for (const mistake of mistakes) console.error(`- ${mistake}`)
  process.exit(1)
}
const all = Object.values(fixes)
const omitted = all.filter((fix) => fix.omit).length
console.log(`data/question-fixes.json is fine: ${all.length - omitted} questions corrected, ${omitted} left out.`)
