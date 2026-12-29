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
    settings.mode === 'typed' ? 'Freeform answers' : 'Multiple choice',
    `${settings.answerSeconds} seconds per question`,
  ]
}

/** "+7", "0" or "−10", with a real minus sign. */
export function signed(points: number): string {
  return points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0'
}
