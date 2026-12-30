// Checks the categories and jokes of the letter game after you change them:  npm run words

import { readFileSync } from 'node:fs'

const read = (name: string) => {
  try {
    return JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'))
  } catch (error) {
    console.error(`data/${name} can't be read. Is a comma or quote missing?\n${(error as Error).message}`)
    process.exit(1)
  }
}
const categories = read('word-categories.json')
const jokes = read('word-humor.json')

// Only now, because these read the files too and would fail less politely.
const { findCategoryMistakes } = await import('../shared/wordCategories.ts')
const { findWordHumorMistakes } = await import('../shared/wordHumor.ts')
const mistakes = [
  ...findCategoryMistakes(categories.groups).map((mistake) => `word-categories.json, ${mistake}`),
  ...findWordHumorMistakes(jokes).map((mistake) => `word-humor.json, ${mistake}`),
]
if (mistakes.length > 0) {
  console.error('The files of the letter game have mistakes:')
  for (const mistake of mistakes) console.error(`- ${mistake}`)
  process.exit(1)
}
const lists = Object.values(categories.groups as Record<string, string[]>)
console.log(`The letter game is fine: ${lists.flat().length} categories in ${lists.length} groups, ${jokes.awards.length} awards of its own.`)
