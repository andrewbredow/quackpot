// The jokes of the letter game, from data/word-humor.json. Those it shares with
// trivia are in humor.ts.

import data from '../data/word-humor.json' with { type: 'json' }
import { LONGEST_LINE, LONGEST_NAME, type HeckleLine } from './humor.ts'

export const WORD_AWARD_IDS = [
  'duckingProfane', 'pottyMouth', 'dirtyMind',
  'birdsOfAFeather', 'fowlPlay', 'offADucksBack', 'tongueTwister', 'emptyNest',
  'alphabetSoup', 'rareBird', 'earlyBird', 'grumpyGoose', 'longBill',
] as const
export type WordAwardId = (typeof WORD_AWARD_IDS)[number]

/** What there is to say about everyone's answers in one category. */
export const REVIEW_SITUATIONS = ['nobodyHadOne', 'allTheSame', 'someTheSame', 'allDifferent', 'onlyOne', 'votedOut', 'overruled'] as const
export type ReviewSituation = (typeof REVIEW_SITUATIONS)[number]
const SCORE_SITUATIONS = ['best', 'zero', 'matched'] as const
export type ScoreSituation = (typeof SCORE_SITUATIONS)[number]

const WORD_LISTS = ['potty', 'swears', 'dirty'] as const

export type WordHumor = {
  awardWords: Record<(typeof WORD_LISTS)[number], string[]>
  letter: { laying: string[]; plain: string; lines: HeckleLine[] }
  review: Record<ReviewSituation, HeckleLine[]>
  scores: Record<ScoreSituation, HeckleLine[]>
  awards: { id: WordAwardId; emoji: string; name: string; tagline: string; rule: string }[]
}

export const wordHumor = data as unknown as WordHumor

/** Lists everything that's wrong with the file, naming each bad entry. */
export function findWordHumorMistakes(file: unknown): string[] {
  const mistakes: string[] = []
  const { letter, review, scores, awardWords, awards } = (file ?? {}) as Partial<Record<string, any>>

  const checkText = (where: string, value: unknown, longest: number, hasLetter = false) => {
    if (typeof value !== 'string' || !value.trim()) return void mistakes.push(`${where} is missing or empty`)
    if (value.length > longest) mistakes.push(`${where}: "${value}" is ${value.length} characters, ${longest} is the most that fits`)
    if (value.includes('{letter}') !== hasLetter) mistakes.push(`${where}: "${value}" ${hasLetter ? 'needs' : 'can’t have'} {letter}`)
    if (/\{(?!letter\})/.test(value)) mistakes.push(`${where}: "${value}" has something in braces that the game doesn't know`)
  }
  const checkLines = (where: string, lines: unknown, hasLetter = false) => {
    if (!Array.isArray(lines) || lines.length === 0) return void mistakes.push(`${where}: needs a list with at least one line`)
    lines.forEach((line, index) => {
      if (typeof line?.emoji !== 'string' || !line.emoji) mistakes.push(`${where}, number ${index + 1}: "emoji" is missing`)
      checkText(`${where}, number ${index + 1}`, line?.text, LONGEST_LINE, hasLetter)
    })
  }

  if (!Array.isArray(letter?.laying) || letter.laying.length === 0) mistakes.push('letter, laying: needs a list with at least one line')
  else letter.laying.forEach((text: unknown, index: number) => checkText(`letter, laying, number ${index + 1}`, text, LONGEST_LINE))
  checkText('letter, plain', letter?.plain, LONGEST_LINE, true)
  checkLines('letter, lines', letter?.lines, true)
  for (const situation of REVIEW_SITUATIONS) checkLines(`review, ${situation}`, review?.[situation])
  for (const situation of SCORE_SITUATIONS) checkLines(`scores, ${situation}`, scores?.[situation])

  for (const name of WORD_LISTS) {
    const words: unknown = awardWords?.[name]
    if (!Array.isArray(words) || !words.every((word) => typeof word === 'string' && word.trim())) mistakes.push(`awardWords, ${name}: needs a list of words`)
  }

  const list: any[] = Array.isArray(awards) ? awards : []
  for (const id of WORD_AWARD_IDS) {
    if (list.filter((award) => award?.id === id).length !== 1) mistakes.push(`awards: "${id}" must be there once`)
  }
  for (const award of list) {
    if (!WORD_AWARD_IDS.includes(award?.id)) mistakes.push(`awards: the game has no award "${award?.id}"`)
    if (typeof award?.emoji !== 'string' || !award.emoji) mistakes.push(`awards, ${award?.id}: "emoji" is missing`)
    checkText(`awards, ${award?.id}, name`, award?.name, LONGEST_NAME)
    checkText(`awards, ${award?.id}, tagline`, award?.tagline, LONGEST_LINE)
  }
  return mistakes
}
