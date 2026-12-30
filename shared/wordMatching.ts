// What the letter game can check by itself: the letter, and whether two answers
// are the same. Whether an answer fits the category is up to the players.

import { editDistance, normalize } from './matching.ts'

const ARTICLES = ['the', 'a', 'an']

/** "The Élan's Two" becomes ["elans", "two"]. An article only stays if it's all there is. */
function wordsOf(answer: string): string[] {
  const words = answer
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/['’‘`´]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const withoutArticles = words.filter((word) => !ARTICLES.includes(word))
  return withoutArticles.length > 0 ? withoutArticles : words
}

/** Is one of these words, or its plural, in the answer? Whole words only: "class" is no swear. */
export function hasWordFrom(answer: string, list: string[]): boolean {
  const text = ` ${wordsOf(answer).join(' ')} `
  return list.some((word) => [word, `${word}s`, `${word}es`].some((form) => text.includes(` ${form.toLowerCase()} `)))
}

export function isBlank(answer: string): boolean {
  return wordsOf(answer).length === 0
}

/** The first word counts, apart from "the" and "a". Of a person, any part of the name does. */
export function startsWithLetter(answer: string, letter: string, isPerson: boolean): boolean {
  const words = wordsOf(answer)
  return (isPerson ? words : words.slice(0, 1)).some((word) => word.startsWith(letter.toLowerCase()))
}

/** How many words have the letter, as long as the answer counts at all: 2 for "Peter Pan", 3 for "Peter Piper's pickles". */
export function countStack(answer: string, letter: string, isPerson: boolean): number {
  return startsWithLetter(answer, letter, isPerson) ? wordsOf(answer).filter((word) => word.startsWith(letter.toLowerCase())).length : 0
}

/** Typos in long words are the same answer. Short ones are too often another word: "bear" and "beer". */
function typosAllowed(length: number): number {
  return length >= 12 ? 2 : length >= 7 ? 1 : 0
}

export function isSameAnswer(a: string, b: string): boolean {
  const [one, other] = [a, b].map((answer) => normalize(answer).replace(/ /g, ''))
  if (one === other || one + 's' === other || other + 's' === one) return true
  return editDistance(one, other) <= typosAllowed(Math.min(one.length, other.length))
}
