// Tapping an answer to heckle it. Taps are passed on but never saved: they only
// matter for a few seconds, and saving them would use up the free plan.

export const REACTIONS = [
  { id: 'quack', emoji: '🦆', label: 'Quack' },
  { id: 'really', emoji: '🤨', label: 'Really?' },
  { id: 'ha', emoji: '😂', label: 'Ha!' },
  { id: 'bold', emoji: '👏', label: 'Bold' },
] as const
export type Reaction = (typeof REACTIONS)[number]['id']

export const MOST_SHOWN = 5 // counts stop here, so that nobody gets buried
export const MOST_TAPS = 40 // per player and question

/** What one player tapped for the current question, by answer. */
export type Taps = { round: string; count: number; at: number; byAnswer: Record<string, Reaction> }

/** By answer: how many of each, in the order of REACTIONS. */
export type ReactionCounts = Record<string, number[]>

export function isReaction(value: unknown): value is Reaction {
  return REACTIONS.some((reaction) => reaction.id === value)
}

/** One reaction for each answer: another one replaces it, null takes it back. */
export function tap(taps: Taps | null, round: string, answerId: string, reaction: Reaction | null, now: number): Taps | null {
  const current = taps?.round === round ? taps : { round, count: 0, at: 0, byAnswer: {} }
  if (current.count >= MOST_TAPS) return null
  const { [answerId]: _, ...others } = current.byAnswer
  return { round, count: current.count + 1, at: now, byAnswer: reaction ? { ...others, [answerId]: reaction } : others }
}

/** Adds up everyone's taps. Says how many, never who. */
export function countReactions(everyone: Taps[], round: string, answerIds: string[]): ReactionCounts {
  const counts: ReactionCounts = {}
  for (const taps of everyone) {
    if (taps.round !== round) continue
    for (const [answerId, reaction] of Object.entries(taps.byAnswer)) {
      if (!answerIds.includes(answerId)) continue
      counts[answerId] ??= REACTIONS.map(() => 0)
      const index = REACTIONS.findIndex(({ id }) => id === reaction)
      counts[answerId][index] = Math.min(MOST_SHOWN, counts[answerId][index] + 1)
    }
  }
  return counts
}
