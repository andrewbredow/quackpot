// Turns the server's room into what one phone may see. The right answer and
// the wagers are only added during the reveal, and the other players' answers
// only once you have given yours. So a curious player can't find them in the
// browser's developer tools.

import { groupAnswers, maySeeAnswers } from './answers.ts'
import { hasRemarkSpace, heckleOnScreen, remarkOnScreen, streakBadge } from './heckles.ts'
import { helpersLeft, peekIdsFor } from './helpers.ts'
import { countVotes, currentScore, isFinalNext, isFinalRound, isReady, scoreBefore, wagersLeft } from './game.ts'
import { wordResultsFor, wordsViewFor } from './wordView.ts'
import type { PlayerView, Room, RoomView } from './types.ts'

export function viewFor(room: Room, youId: string, now: number): RoomView {
  const { phase, round, final } = room
  const isReveal = phase === 'reveal'
  // Still there during the suspense, but without anything about the result.
  const showQuestion = phase === 'question' || phase === 'calculating' || isReveal
  const isCountdown = phase === 'countdown'
  const isFinal = (isCountdown && isFinalNext(room)) || phase === 'finalIntro' || phase === 'vote' || phase === 'finalWager' || (showQuestion && isFinalRound(room, round!.number))
  const yourSubmission = showQuestion ? round!.submissions[youId] : undefined

  const scores = room.players.map((player) => currentScore(room, player.id))
  const players = room.players.map((player, index): PlayerView => ({
    id: player.id,
    name: player.name,
    duck: player.duck,
    hasPhoto: player.hasPhoto,
    connected: player.connected,
    score: scores[index],
    rank: 1 + scores.filter((score) => score > scores[index]).length,
    isReady: isReady(room, player.id),
  }))

  const you = room.players.find((player) => player.id === youId)!
  const yourPeek = showQuestion ? round!.peeks[youId] : undefined
  const yourCrumbs = showQuestion ? round!.crumbs[youId] : undefined

  const records = isReveal ? room.history[room.history.length - 1] : null

  return {
    code: room.code,
    game: room.game,
    phase,
    settings: room.settings,
    questionCount: room.questionCount,
    players,
    hostId: room.hostId,
    gamesStarted: room.gamesStarted,
    youId,
    // How long is left, not the time it ends: phone clocks can't be trusted.
    timeLeftMs: room.deadline === null || (phase === 'vote' && final!.isClosed) ? null : Math.max(0, room.deadline - now),
    roundNumber: room.game === 'words' ? room.words.rounds.length : isFinal ? room.settings.rounds + 1 : isCountdown ? 1 : (round?.number ?? 0),
    isFinal,
    question: showQuestion
      ? {
          category: round!.question.category,
          difficulty: round!.difficulty ?? round!.question.difficulty, // older rooms don't have the first
          text: round!.question.text,
          options: yourCrumbs?.options ?? round!.options,
          isTrueFalse: round!.question.kind === 'truefalse',
        }
      : null,
    yourAnswer: yourSubmission?.answer ?? null,
    yourWager: isFinal ? (final?.wagers[youId] ?? null) : (yourSubmission?.wager ?? null),
    yourWagersLeft: wagersLeft(room, youId),
    helperIds: room.hostId === youId ? room.players.filter((player) => player.hasHelpers).map((player) => player.id) : null,
    yourHelpers: helpersLeft(room, you),
    peekIds: peekIdsFor(room, you),
    yourPeek: yourPeek ? { playerId: yourPeek.playerId, name: yourPeek.name, answer: yourPeek.answer, line: yourPeek.line } : null,
    yourCrumbs: yourCrumbs ? { hint: yourCrumbs.hint, line: yourCrumbs.line } : null,
    copiedLines: maySeeAnswers(room, youId) ? Object.values(round!.peeks).filter((peek) => peek.playerId === youId).map((peek) => peek.copiedLine) : [],
    answers: maySeeAnswers(room, youId) ? groupAnswers(room) : null,
    hasRemarkSpace: hasRemarkSpace(room, youId),
    remark: remarkOnScreen(room, youId),
    correctAnswer: isReveal ? round!.question.answer : null,
    results:
      (phase === 'scores' ? wordResultsFor(room) : records?.map((record) => ({
        playerId: record.playerId,
        answered: record.answered,
        answer: record.answer,
        correct: record.correct,
        wager: record.wager,
        points: record.score - scoreBefore(room, record.playerId),
      }))) ?? null,
    yourBadge: isReveal ? streakBadge(room.history, youId) : null,
    heckle: phase === 'scores' ? (room.settings.heckles ? (room.words.personal[youId] ?? null) : null) : heckleOnScreen(room, youId),
    final:
      isFinal && final
        ? {
            category: final.category,
            choices: final.choices,
            votes: final.votes,
            wasTie: final.wasTie,
            difficulty: final.difficulty,
            voteCounts: final.difficulty ? countVotes(final.votes) : null,
          }
        : null,
    awards: phase === 'awards' ? room.awards : [],
    yourAward: phase === 'awards' ? (room.personalAwards[youId] ?? null) : null,
    pickerId: phase === 'awards' ? room.pickerId : null,
    pickerDone: room.pickerDone,
    words: wordsViewFor(room, youId),
  }
}
