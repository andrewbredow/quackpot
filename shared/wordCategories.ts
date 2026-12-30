// The categories of the letter game, from data/word-categories.json.

import data from '../data/word-categories.json' with { type: 'json' }
import { pickRandom, shuffle } from './questions.ts'

export type WordCategory = { text: string; isPerson: boolean }

/** In this group a last name may start with the letter too. */
const PEOPLE = 'people'
export const LONGEST_CATEGORY = 44 // two lines on a small phone
export const FEWEST_IN_GROUP = 12 // for the longest game

export const categoryGroups = data.groups as Record<string, string[]>

/**
 * A list for one round: about as many from every group, in random order, and
 * none that this room has had, until a group runs out.
 */
export function pickCategories(count: number, used: string[], random: () => number, groups = categoryGroups): WordCategory[] {
  const names = shuffle(Object.keys(groups), random)
  const picked: WordCategory[] = []
  for (let index = 0; picked.length < count; index++) {
    const name = names[index % names.length]
    const others = groups[name].filter((text) => !picked.some((category) => category.text === text))
    const fresh = others.filter((text) => !used.includes(text))
    const text = pickRandom(fresh.length > 0 ? fresh : others, random)
    picked.push({ text, isPerson: name === PEOPLE })
  }
  return shuffle(picked, random)
}

/** Lists everything that's wrong with the file. */
export function findCategoryMistakes(groups: unknown): string[] {
  const mistakes: string[] = []
  const seen = new Set<string>()
  const entries = Object.entries((groups ?? {}) as Record<string, unknown>)
  if (!entries.some(([name]) => name === PEOPLE)) mistakes.push(`there is no group "${PEOPLE}"`)
  for (const [name, list] of entries) {
    if (!Array.isArray(list) || list.length < FEWEST_IN_GROUP) {
      mistakes.push(`${name}: needs a list of at least ${FEWEST_IN_GROUP} categories`)
      continue
    }
    for (const text of list) {
      if (typeof text !== 'string' || !text.trim()) mistakes.push(`${name}: a category is empty`)
      else if (text.length > LONGEST_CATEGORY) mistakes.push(`${name}: "${text}" is ${text.length} characters, ${LONGEST_CATEGORY} is the most that fits`)
      if (seen.has(String(text).toLowerCase())) mistakes.push(`${name}: "${text}" is there twice`)
      seen.add(String(text).toLowerCase())
    }
  }
  return mistakes
}
