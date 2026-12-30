// What players see of each other's answers while they wait. Only those who can
// no longer answer get to see them, and never whether an answer is right.

import type { AnswerRow, Room } from './types.ts'
import { wordRowsOnScreen } from './wordView.ts'

/**
 * The same answer, apart from capitals, spaces and punctuation. This is on
 * purpose not the check for right answers: if "Beetoven" and "Beethoven" ended
 * up together, that would say something about the right answer.
 */
function sameTextKey(answer: string): string {
  const letters = answer.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  return letters || answer // for answers like "+"
}

/** Everyone's answers so far, the same ones together, in the order they came in. */
export function groupAnswers(room: Room): AnswerRow[] {
  const { submissions, options } = room.round!
  const isHere = new Set(room.players.map((player) => player.id))
  const inOrder = Object.entries(submissions)
    .filter(([playerId, { answer }]) => answer && isHere.has(playerId))
    .sort(([, a], [, b]) => a.timeMs - b.timeMs)

  const rows = new Map<string, AnswerRow>()
  for (const [playerId, { answer }] of inOrder) {
    // Options are compared exactly: "cos(x)" and "-cos(x)" are different buttons.
    const key = options ? answer : sameTextKey(answer)
    const row = rows.get(key)
    if (row) row.playerIds.push(playerId)
    else rows.set(key, { id: playerId, text: answer, playerIds: [playerId] })
  }
  return [...rows.values()]
}

/** Whether this player can heckle right now, in either game. */
export function mayHeckle(room: Room, playerId: string): boolean {
  return room.phase === 'review' || maySeeAnswers(room, playerId)
}

/** The answers they can do that to. */
export function answersToHeckle(room: Room): AnswerRow[] {
  return room.phase === 'review' ? wordRowsOnScreen(room) : room.round ? groupAnswers(room) : []
}

/** Only once you've answered or run out of time, so that nobody can copy. */
export function maySeeAnswers(room: Room, playerId: string): boolean {
  if (room.phase === 'calculating') return true
  return room.phase === 'question' && playerId in room.round!.submissions
}
