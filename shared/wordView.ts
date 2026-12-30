// What one phone may see of the letter game. Other players' answers only come
// once the time is up, and who voted against an answer never does.

import type { AnswerRow, ResultView, Room, WordRowView, WordsView } from './types.ts'
import { currentRound, isDoneWriting, judgeRow, resultsOf, rowKey, votesAgainst, votesNeeded } from './words.ts'

/** The answers on screen, without those of players who left. */
export function wordRowsOnScreen(room: Room): AnswerRow[] {
  const isHere = (id: string) => room.players.some((player) => player.id === id)
  return currentRound(room).rows[room.words.reviewing]
    .map(({ id, text, playerIds }) => ({ id, text, playerIds: playerIds.filter(isHere) }))
    .filter((row) => row.playerIds.length > 0)
}

export function wordsViewFor(room: Room, youId: string): WordsView | null {
  const { words, phase } = room
  if (room.game !== 'words' || words.rounds.length === 0 || phase === 'lobby' || phase === 'awards') return null
  const round = currentRound(room)
  const isReview = phase === 'review'
  const rows = isReview ? wordRowsOnScreen(room) : []

  return {
    letter: round.letter,
    // The categories come with the time, not before it.
    categories: phase === 'writing' ? round.categories : [],
    yourAnswers: phase === 'writing' ? (round.sheets[youId]?.answers ?? []) : [],
    isDone: phase === 'writing' && isDoneWriting(room, youId),
    review: isReview
      ? {
          number: words.reviewing + 1,
          count: round.categories.length,
          category: round.categories[words.reviewing].text,
          rows: rows.map((shown): WordRowView => {
            const row = round.rows[words.reviewing].find((candidate) => candidate.id === shown.id)!
            const { points, reason, gotHostHelp } = judgeRow(room, words.reviewing, row)
            const votes = votesAgainst(room, words.reviewing, row)
            const isRuled = rowKey(words.reviewing, row.id) in round.rulings
            return {
              ...shown,
              points,
              reason,
              byHost: isRuled,
              gotHostHelp,
              votes: votes.length,
              needed: votesNeeded(room, row),
              youVoted: votes.includes(youId),
              canVote: !row.problem && !isRuled && !row.playerIds.includes(youId),
            }
          }),
          blankIds: room.players.filter((player) => player.id in round.sheets && !rows.some((row) => row.playerIds.includes(player.id))).map((player) => player.id),
        }
      : null,
    // The letter's line is no joke to leave out: with heckles off it's a plain one.
    line: phase === 'letter' || room.settings.heckles ? words.line : null,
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
