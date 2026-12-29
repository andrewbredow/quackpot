// Decides whether a typed answer is close enough to the right one.
//
// The idea: tidy both texts up (case, accents, punctuation, "the"), then count
// how many letters differ. A few typos are fine in a long answer, none in a
// short one. Numbers must be exactly right.

import { lastNamesOf } from './lastNames.ts'

const SPECIAL_LETTERS: Record<string, string> = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ð: 'd', þ: 'th', ł: 'l', đ: 'd' }

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16',
  seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50',
  sixty: '60', seventy: '70', eighty: '80', ninety: '90',
}

// So that "World War II" and "World War 2" match, but "World War I" doesn't.
const ROMAN_NUMERALS: Record<string, string> = {
  ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16',
}
// These are also ordinary letters, so they only count at the end ("Elizabeth I").
const ROMAN_NUMERALS_AT_END: Record<string, string> = { i: '1', v: '5', x: '10' }

/** "The Café, No. 2" becomes "cafe no 2". */
export function normalize(text: string): string {
  const words = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // the accents, now separate from their letters
    .replace(/[æœøßðþłđ]/g, (letter) => SPECIAL_LETTERS[letter])
    .replace(/&/g, ' and ')
    .replace(/(\d),(?=\d{3})/g, '$1') // 1,000 -> 1000
    .replace(/['’‘`´]/g, '') // don't -> dont
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .replace(/\.(?!\d)|(?<!\d)\./g, ' ') // keep only decimal points
    .trim()
    .split(/\s+/)

  // Leave "The The" and "A" alone rather than ending up with nothing.
  const withoutArticles = words.filter((word) => !['the', 'a', 'an'].includes(word))
  const kept = withoutArticles.length > 0 ? withoutArticles : words

  return kept
    .map((word, index) => {
      const isLast = index === kept.length - 1 && index > 0
      return NUMBER_WORDS[word] ?? ROMAN_NUMERALS[word] ?? (isLast ? ROMAN_NUMERALS_AT_END[word] : undefined) ?? word
    })
    .join(' ')
}

/** How many single-letter edits (add, remove, change, swap neighbors) turn a into b. */
export function editDistance(a: string, b: string): number {
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)]
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i]
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + change)
      const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]
      if (isSwap) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[a.length][b.length]
}

export function typosAllowed(length: number): number {
  if (length <= 3) return 0
  if (length <= 7) return 1
  if (length <= 12) return 2
  return 3
}

function numbersIn(normalized: string): string {
  return (normalized.match(/\d+(\.\d+)?/g) ?? []).join(',')
}

function withoutSpaces(text: string): string {
  return text.replace(/ /g, '')
}

/** The same apart from case, accents, punctuation, spaces and "the". */
export function isSameText(a: string, b: string): boolean {
  return withoutSpaces(normalize(a)) === withoutSpaces(normalize(b))
}

/** Distance between two normalized texts. "spider man" and "spiderman" count as the same. */
function distanceBetween(guess: string, target: string): number {
  if (numbersIn(guess) !== numbersIn(target)) return Infinity
  const guessLetters = withoutSpaces(guess)
  const targetLetters = withoutSpaces(target)
  // An extra or missing plural "s" is never the point of the question.
  if (guessLetters.length > 2 && (guessLetters + 's' === targetLetters || targetLetters + 's' === guessLetters)) return 0.5
  return editDistance(guessLetters, targetLetters)
}

/** Shorter ways of writing the same answer that we also accept. */
function shortForms(answer: string): string[] {
  const forms: string[] = []
  // "Bubbles (2016)" -> "Bubbles"
  const withoutBrackets = answer.replace(/\s*\([^)]*\)/g, '').trim()
  if (withoutBrackets && withoutBrackets !== answer) forms.push(withoutBrackets)
  // "882 ft | 268.8 m" -> either half
  if (answer.includes('|')) forms.push(...answer.split('|'))
  // "50 years" -> "50"
  const numberWithUnit = normalize(answer).match(/^(\d+(?:\.\d+)?) \D+$/)
  if (numberWithUnit) forms.push(numberWithUnit[1])
  return forms.map(normalize).filter(Boolean)
}

/**
 * Is this typed guess right? `wrong` are the question's wrong options. When
 * the answer is a person, their last name is enough.
 */
export function isTypedAnswerRight(guess: string, answer: string, wrong: string[], isPerson = false, accept: string[] = []): boolean {
  return countTypos(guess, answer, wrong, isPerson, accept) !== null
}

/**
 * How many letters an accepted guess is off by, or null if it's wrong.
 * `accept` are other right answers for this one question.
 */
export function countTypos(guess: string, answer: string, wrong: string[], isPerson = false, accept: string[] = []): number | null {
  if (guess.trim() && guess.trim() === answer) return 0 // for answers like "+"
  const cleanGuess = normalize(guess)
  if (!cleanGuess) return null
  if (isSameText(guess, answer)) return 0

  const formsOf = (text: string) => {
    const lastNames = isPerson ? lastNamesOf(text).map(normalize) : []
    return [normalize(text), ...shortForms(text), ...lastNames]
  }
  const targets = [...formsOf(answer), ...accept.map(normalize)]
  const matches = targets
    .map((target) => ({ distance: distanceBetween(cleanGuess, target), allowed: typosAllowed(withoutSpaces(target).length) }))
    .filter(({ distance, allowed }) => distance <= Math.max(allowed, 0.5))
  if (matches.length === 0) return null
  const distanceToAnswer = Math.min(...matches.map((match) => match.distance))

  // A guess at least as close to a wrong option is a wrong guess, not a typo.
  // This also turns down "Roosevelt" when two Roosevelts are among the options.
  const wrongTargets = wrong.flatMap(formsOf)
  const isCloserToWrong = wrongTargets.some((target) => distanceBetween(cleanGuess, target) <= distanceToAnswer)
  // A plural "s" too many counts as half: close enough not to be a typo.
  return isCloserToWrong ? null : Math.floor(distanceToAnswer)
}
