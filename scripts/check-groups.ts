// Checks which categories are played as one:  npm run categories

import { checkGroups } from '../shared/groups.ts'
import { listCategories } from '../shared/questions.ts'
import { askedQuestions, groups, original, triviaApi } from './data.ts'

const { mistakes, notes } = checkGroups([...original, ...triviaApi], groups)
if (notes.length > 0) {
  console.log('Good to know:')
  for (const note of notes) console.log(`- ${note}`)
}
if (mistakes.length > 0) {
  console.error('data/category-groups.json has mistakes:')
  for (const mistake of mistakes) console.error(`- ${mistake}`)
  process.exit(1)
}
const categories = listCategories(askedQuestions())
console.log(`data/category-groups.json is fine. The game has ${categories.length} categories:`)
for (const { name, count } of categories) console.log(`  ${name}: ${count}`)
