// Streak badges and heckles: who gets one, and which.

import { humor, type HeckleGroup, type HeckleLine, type StreakBadge } from './humor.ts'
import { pickRandom } from './questions.ts'
import type { PlayerRecord, Room } from './types.ts'

export type HeckleState = {
  used: string[] // lines this game has already used, oldest first
  // For the results on screen. Kept, so that a corrected result and back again
  // doesn't roll the dice twice.
  isTurn: Record<string, boolean> // by player id, or EVERYONE
  lines: Record<string, HeckleLine> // by player id and group
  lobby: HeckleLine | null
  skipped: HeckleLine | null // about the question that was just skipped
  calculating: HeckleLine | null // while the answers are checked
}

const EVERYONE = 'everyone'

export const noHeckles = (): HeckleState => ({ used: [], isTurn: {}, lines: {}, lobby: null, skipped: null, calculating: null })

function rollTheDice(random: () => number): boolean {
  return random() < 1 / humor.heckleSettings.showAboutOneIn
}

/** A line nobody has seen this game. If there is none left, one from long ago. */
function pickLine(state: HeckleState, lines: HeckleLine[], random: () => number): HeckleLine {
  let choices = lines.filter((line) => !state.used.includes(line.text))
  if (choices.length === 0) {
    const oldestFirst = [...lines].sort((a, b) => state.used.indexOf(a.text) - state.used.indexOf(b.text))
    choices = oldestFirst.slice(0, Math.ceil(lines.length / 2))
  }
  const line = pickRandom(choices, random)
  state.used = [...state.used.filter((text) => text !== line.text), line.text]
  return line
}

// ---------- Lobby and skipped questions ----------

export function heckleLobby(state: HeckleState, random: () => number): void {
  if (rollTheDice(random)) state.lobby = pickLine(state, humor.heckles.waitingInLobby, random)
}

export function heckleSkip(state: HeckleState, random: () => number): void {
  if (rollTheDice(random)) state.skipped = pickLine(state, humor.heckles.hostSkipped, random)
}

export function pickCalculatingLine(state: HeckleState, random: () => number): void {
  state.calculating = pickLine(state, humor.calculating, random)
}

// ---------- Results ----------

/** The most specific group that fits this player's result. */
function groupFor(room: Room, records: PlayerRecord[], record: PlayerRecord): HeckleGroup | null {
  const { rounds } = room.settings
  const isFinal = room.round!.number > rounds
  // Someone whose phone is off didn't "miss" the question.
  const playing = records.filter((other) => other.connected || other.answered)
  const missed = playing.filter((other) => !other.correct)

  // These are about the lowest and highest wager, which the final doesn't have.
  if (record.correct && isFinal) return record.wager === 0 ? 'rightWithZeroBet' : null
  if (record.correct) return record.wager === 1 ? 'rightWithLowestWager' : null
  if (playing.length >= 2 && missed.length === playing.length) return 'everybodyMissedIt'
  if (playing.length >= 3 && missed.length === 1) return 'onlyOneMissedIt'
  if (!record.answered) return 'ranOutOfTime'
  if (record.wager === rounds && !isFinal) return 'wrongWithTopWager'
  return 'wrong'
}

/** Decides who gets heckled about these results. Again after a correction. */
export function heckleResults(room: Room, isNewRound: boolean, random: () => number): void {
  const state = room.heckles
  const records = room.history[room.history.length - 1]
  if (isNewRound) {
    state.lines = {}
    state.isTurn = { [EVERYONE]: rollTheDice(random) }
    for (const { playerId } of records) state.isTurn[playerId] = rollTheDice(random)
  }
  for (const record of records) {
    const group = groupFor(room, records, record)
    if (!group) continue
    const who = group === 'everybodyMissedIt' ? EVERYONE : record.playerId
    // This one stands in for the points, so it isn't left to chance.
    const isTurn = state.isTurn[who] || group === 'rightWithZeroBet'
    if (!isTurn || state.lines[`${who} ${group}`]) continue
    const wasTyped = group === 'wrong' && room.round!.options === null
    const line = pickLine(
      state,
      wasTyped ? [...humor.heckles.wrongTyped, ...humor.heckles.wrong] : humor.heckles[group],
      random,
    )
    state.lines[`${who} ${group}`] = { ...line, text: line.text.replace('{wager}', String(record.wager)) }
  }
}

/** The heckle on this player's screen right now, if any. */
export function heckleOnScreen(room: Room, playerId: string): HeckleLine | null {
  const state = room.heckles
  if (room.phase === 'calculating') return state.calculating
  if (!room.settings.heckles) return null
  if (room.phase === 'lobby') return state.lobby
  if (room.phase === 'question') return state.skipped
  if (room.phase !== 'reveal') return null

  const records = room.history[room.history.length - 1]
  // When everybody missed it, someone who only just joined may laugh too.
  const record = records.find((candidate) => candidate.playerId === playerId) ?? records[0]
  const group = record && groupFor(room, records, record)
  if (!group || (record.playerId !== playerId && group !== 'everybodyMissedIt')) return null
  return state.lines[`${group === 'everybodyMissedIt' ? EVERYONE : playerId} ${group}`] ?? null
}

// ---------- Streaks ----------

/** The badge for a streak that has just reached one of the lengths in the joke file. */
export function streakBadge(history: PlayerRecord[][], playerId: string): StreakBadge | null {
  const results = history.flatMap((round) => round.filter((record) => record.playerId === playerId)).map((record) => record.correct)
  if (results.length === 0) return null
  const latest = results[results.length - 1]
  const streak = results.length - 1 - results.lastIndexOf(!latest)
  const badges = latest ? humor.streakBadges.right : humor.streakBadges.wrong
  return badges.find((badge) => badge.streak === streak) ?? null
}
