// Wording that several screens share.

import { FAMILY, MINI_GAME, MIXED } from '../shared/config.ts'
import type { GameId } from '../shared/games.ts'
import type { Difficulty, PlayerView, Settings } from '../shared/types.ts'

export const DIFFICULTY_LABELS: Record<Difficulty | 'mixed', string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  mixed: 'Mixed',
}

export function categoryLabel(category: string): string {
  if (category === MIXED) return 'A bit of everything'
  if (category === FAMILY) return 'Family mix'
  return category
}

/** "90 seconds", or "3 minutes". */
export function describeSeconds(seconds: number): string {
  if (seconds < 120 && seconds !== 60) return `${seconds} seconds`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}${seconds % 60 ? '½' : ''} ${seconds === 60 ? 'minute' : 'minutes'}`
}

/** "You, Nana and Priya", or "You, Nana and 5 more". */
export function listNames(players: PlayerView[], youId: string, you = 'You'): string {
  const names = players.filter((player) => player.id !== youId).map((player) => player.name)
  if (names.length < players.length) names.unshift(you)
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}

export function describeSettings(game: GameId, settings: Settings): string[] {
  if (game === 'words') {
    const { rounds, categories, seconds, stackingPoints } = settings.words
    return [
      rounds === 1 ? '1 round' : `${rounds} rounds, each with a new letter`,
      `${categories === MINI_GAME ? 'Mini game: ' : ''}${categories} categories in ${describeSeconds(seconds)}`,
      ...(stackingPoints ? ['Stacking points: one for every word with the letter'] : []),
    ]
  }
  return [
    categoryLabel(settings.category),
    `${settings.rounds} questions and a final`,
    settings.difficulty === 'mixed' ? 'Mixed difficulty' : `${DIFFICULTY_LABELS[settings.difficulty]} questions`,
    settings.mode === 'typed' ? 'Freeform answers' : 'Multiple choice',
    `${settings.answerSeconds} seconds per question`,
  ]
}

/** "+7", "0" or "−10", with a real minus sign. */
export function signed(points: number): string {
  return points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0'
}
