// Wording that several screens share.

import { FAMILY, MIXED } from '../shared/config.ts'
import type { Difficulty, Settings } from '../shared/types.ts'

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

export function describeSettings(settings: Settings): string[] {
  return [
    categoryLabel(settings.category),
    `${settings.rounds} questions and a final`,
    settings.difficulty === 'mixed' ? 'Mixed difficulty' : `${DIFFICULTY_LABELS[settings.difficulty]} questions`,
    ...(settings.ratings === 'original' ? ['Original difficulty ratings'] : []),
    settings.mode === 'typed' ? 'Type your answers' : 'Multiple choice',
    `${settings.answerSeconds} seconds per question`,
  ]
}

export function pointsLabel(points: number): string {
  return points === 1 ? '1 point' : `${points} points`
}
