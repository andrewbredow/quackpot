// What one phone may see of the letter game. Other players' answers only come
// once the time is up.

import type { AnswerRow, ResultView, Room, WordRowView, WordsView } from './types.ts'
import { currentRound, isDoneWriting, judgeRow, resultsOf, rowKey, thumbsFor, votesNeeded } from './words.ts'

/** The answers in a category, without those of players who left. */
export function wordRowsOnScreen(room: Room, category = room.words.reviewing): AnswerRow[] {
  const isHere = (id: string) => room.players.some((player) => player.id === id)
  return currentRound(room).rows[category]
    .map(({ id, text, playerIds }) => ({ id, text, playerIds: playerIds.filter(isHere) }))
    .filter((row) => row.playerIds.length > 0)
}

export function wordsViewFor(room: Room, youId: string): WordsView | null {
  const { words, phase } = room
  if (room.game !== 'words' || words.rounds.length === 0 || phase === 'lobby' || phase === 'awards') return null
  const round = currentRound(room)
  const ownLook = words.lookingBack[youId]
  const category = phase === 'review' ? (ownLook ?? words.reviewing) : phase === 'scores' ? ownLook : undefined

  return {
    letter: round.letter,
    // The categories come with the time, not before it.
    categories: phase === 'writing' ? round.categories : [],
    yourAnswers: phase === 'writing' ? (round.sheets[youId]?.answers ?? []) : [],
    isDone: phase === 'writing' && isDoneWriting(room, youId),
    review: category === undefined ? null : reviewOf(room, category, ownLook !== undefined),
    // The letter's line is no joke to leave out: with heckles off it's a plain one.
    line: ownLook === undefined && (phase === 'letter' || room.settings.heckles) ? words.line : null,
  }
}

function reviewOf(room: Room, category: number, isLookingBack: boolean): WordsView['review'] {
  const round = currentRound(room)
  const rows = wordRowsOnScreen(room, category).map((shown): WordRowView => {
    const row = round.rows[category].find(({ id }) => id === shown.id)!
    // An earlier one has been counted already, by who was here then.
    const { points, reason, gotHostHelp } = (isLookingBack && round.results[category]?.find(({ id }) => id === row.id)) || judgeRow(room, category, row)
    const isRuled = rowKey(category, row.id) in round.rulings
    return {
      ...shown,
      points,
      reason,
      byHost: isRuled,
      gotHostHelp,
      thumbs: thumbsFor(room, category, row),
      needed: votesNeeded(room, row),
      canVote: !row.problem && !isRuled,
    }
  })
  return {
    number: category + 1,
    count: round.categories.length,
    category: round.categories[category].text,
    rows,
    blankIds: room.players.filter((player) => player.id in round.sheets && !rows.some((row) => row.playerIds.includes(player.id))).map((player) => player.id),
    isLookingBack,
  }
}

/** The round's points in the shape of trivia's results, so that the same list can show them. */
export function wordResultsFor(room: Room): ResultView[] {
  const round = currentRound(room)
  return room.players
    .filter((player) => player.id in round.points!)
    .map(({ id }) => {
      const points = round.points![id]
      const given = resultsOf(round, id)
      const counted = given.filter((result) => result.points > 0).length
      return { playerId: id, answered: given.length > 0, answer: given.length === 0 ? 'No answers' : `${counted} of ${given.length} counted`, correct: points > 0, wager: points, points }
    })
}
