// Checks data/humor.json after you change it:  npm run humor

import { readFileSync } from 'node:fs'
import type { Humor } from '../shared/humor.ts'

let file: Humor
try {
  file = JSON.parse(readFileSync(new URL('../data/humor.json', import.meta.url), 'utf8'))
} catch (error) {
  console.error(`data/humor.json can't be read. Is a comma or quote missing?\n${(error as Error).message}`)
  process.exit(1)
}

// Only now, because this reads the file too and would fail less politely.
const { findHumorMistakes } = await import('../shared/humor.ts')
const mistakes = findHumorMistakes(file)
if (mistakes.length > 0) {
  console.error(`data/humor.json has ${mistakes.length === 1 ? 'a mistake' : `${mistakes.length} mistakes`}:`)
  for (const mistake of mistakes) console.error(`- ${mistake}`)
  process.exit(1)
}
const heckles = Object.values(file.heckles).flat().length
const badges = [...file.streakBadges.right, ...file.streakBadges.wrong].length
console.log(`data/humor.json is fine: ${file.awards.length} awards, ${badges} streak badges, ${heckles} heckles.`)
