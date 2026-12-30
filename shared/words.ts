// The rules of Quackronym, the letter game: everyone gets the same letter and
// the same list of categories. An answer counts if it starts with the letter,
// nobody else has it, and the others don't vote it out.
//
// Rooms, players and hosts work as in trivia, see game.ts, which passes on
// what is about this game. Like there, functions change the room and that's all.

import * as config from './config.ts'
import { pickLine, rollTheDice } from './heckles.ts'
import type { HeckleLine } from './humor.ts'
import { pickRandom } from './questions.ts'
import type { Tools } from './game.ts'
import type { Action, Room, Thumb, WordSettings } from './types.ts'
import { giveWordAwards } from './wordAwards.ts'
import { pickCategories, type WordCategory } from './wordCategories.ts'
import { wordHumor, type ReviewSituation, type ScoreSituation } from './wordHumor.ts'
import { countStack, isBlank, isSameAnswer, startsWithLetter } from './wordMatching.ts'

/** Why an answer doesn't count. */
export type Reason = 'letter' | 'repeat' | 'same' | 'votedOut'

/** One answer in a category, with everyone who gave it. */
export type WordRow = {
  id: string // the first player who gave it
  text: string
  playerIds: string[]
  problem: Exclude<Reason, 'votedOut'> | null // what the game found by itself
  stack: number // how many words have the letter: a point for each, if that option is on
}

/** What a row came to, once the host has gone on. The votes are those against it. */
export type WordResult = WordRow & { points: number; reason: Reason | null; votes: string[]; gotHostHelp: boolean }

export type WordRound = {
  number: number // from 1
  letter: string
  categories: WordCategory[]
  endsAt: number // when the time to write is up
  sheets: Record<string, { answers: string[]; doneAt: number | null }> // by player id
  rows: WordRow[][] // by category, once the time is up
  thumbs: Record<string, Record<string, Thumb>> // by rowKey and player id
  rulings: Record<string, boolean> // the host's last word, by rowKey
  results: WordResult[][] // by category, as far as the host has gone on
  points: Record<string, number> | null // by player id, once the round is over
  away: string[] // who wasn't there when the time was up
}

export type WordsState = {
  rounds: WordRound[] // the last one is being played
  reviewing: number // which category is on screen
  lookingBack: Record<string, number> // players who went to an earlier one by themselves
  usedLetters: string[] // also in earlier games in this room
  usedCategories: string[]
  usedBirths: string[] // jokes about the letter, also in earlier games
  line: HeckleLine | null // for everyone, about the letter or the category
  lineAbout: string | null // the row it's about, if it's about one
  personal: Record<string, HeckleLine> // about the round's scores
}

export const noWords = (): WordsState => ({ rounds: [], reviewing: 0, lookingBack: {}, usedLetters: [], usedCategories: [], usedBirths: [], line: null, lineAbout: null, personal: {} })

export const currentRound = (room: Room): WordRound => room.words.rounds[room.words.rounds.length - 1]
export const rowKey = (category: number, rowId: string) => `${category} ${rowId}`

// ---------- A round ----------

export function startWordGame(room: Room, tools: Tools): void {
  room.words = { ...room.words, rounds: [], personal: {} }
  startLetter(room, tools)
}

function startLetter(room: Room, tools: Tools): void {
  const { words } = room
  let free = config.WORD_LETTERS.filter((letter) => !words.usedLetters.includes(letter))
  if (free.length === 0) {
    // All of them have been played. Start over, but not with the last few.
    words.usedLetters = words.usedLetters.slice(-5)
    free = config.WORD_LETTERS.filter((letter) => !words.usedLetters.includes(letter))
  }
  const letter = pickRandom(free, tools.random)
  const categories = pickCategories(room.settings.words.categories, words.usedCategories, tools.random)
  words.usedLetters.push(letter)
  words.usedCategories.push(...categories.map((category) => category.text))
  words.rounds.push({
    number: words.rounds.length + 1, letter, categories, endsAt: 0, sheets: {}, rows: [], thumbs: {}, rulings: {}, results: [], points: null, away: [],
  })
  words.reviewing = 0
  const line = room.settings.heckles ? pickBirth(words, tools) : { emoji: '🥚', text: wordHumor.letter.plain }
  setLine(room, { ...line, text: fillInLetter(line.text, letter) })
  room.phase = 'letter'
  room.deadline = tools.now() + config.LETTER_MS
}

/** A different one every round, also in the next games, until the room has had them all. */
function pickBirth(words: WordsState, tools: Tools): HeckleLine {
  const { lines } = wordHumor.letter
  let fresh = lines.filter(({ text }) => !words.usedBirths.includes(text))
  if (fresh.length === 0) {
    words.usedBirths = words.usedBirths.slice(-Math.floor(lines.length / 2)) // not the last few again
    fresh = lines.filter(({ text }) => !words.usedBirths.includes(text))
  }
  const line = pickRandom(fresh, tools.random)
  words.usedBirths.push(line.text)
  return line
}

/** "It's a {letter}" becomes "It's a D" or "It's an F", the way you say them. */
export function fillInLetter(text: string, letter: string): string {
  const article = 'AEFHILMNORSX'.includes(letter) ? 'an' : 'a'
  return text.replace(/\ba \{letter\}/, `${article} ${letter}`).replace('{letter}', letter)
}

function startWriting(room: Room, tools: Tools): void {
  setLine(room, null)
  room.phase = 'writing'
  room.deadline = tools.now() + room.settings.words.seconds * 1000
  currentRound(room).endsAt = room.deadline
}

export function isDoneWriting(room: Room, playerId: string): boolean {
  return (currentRound(room).sheets[playerId]?.doneAt ?? null) !== null
}

function saveSheet(room: Room, playerId: string, answers: unknown, isDone: boolean, tools: Tools): void {
  const round = currentRound(room)
  const given = Array.isArray(answers) ? answers : []
  round.sheets[playerId] = {
    answers: round.categories.map((_, index) => (typeof given[index] === 'string' ? given[index].slice(0, config.MAX_WORD_LENGTH) : '')),
    // Someone who goes on writing and is done again loses their place.
    doneAt: isDone ? (round.sheets[playerId]?.doneAt ?? tools.now()) : null,
  }
}

/** Ends the countdown of the letter or the writing. */
export function finishWordPhase(room: Room, tools: Tools): void {
  if (room.phase === 'letter') startWriting(room, tools)
  else if (room.phase === 'writing') startReview(room, tools)
}

// ---------- The answers, one category at a time ----------

function startReview(room: Room, tools: Tools): void {
  const round = currentRound(room)
  round.rows = round.categories.map((_, index) => collectRows(room, round, index))
  round.away = room.players.filter((player) => !player.connected).map((player) => player.id)
  room.phase = 'review'
  room.deadline = null // the host decides when to go on
  showCategory(room, 0, tools)
}

/** Everyone's answers in the order the players joined, the same ones together, and those that can't count last. */
function collectRows(room: Room, round: WordRound, index: number): WordRow[] {
  const { isPerson } = round.categories[index]
  const rows: WordRow[] = []
  for (const { id } of room.players) {
    const answers = round.sheets[id]?.answers ?? []
    const text = (answers[index] ?? '').replace(/\s+/g, ' ').trim()
    if (isBlank(text)) continue
    const hasLetter = startsWithLetter(text, round.letter, isPerson)
    // The same answer only works once on a list. The first one is the one that counts.
    const isRepeat = answers.slice(0, index).some((other, place) => !isBlank(other) && startsWithLetter(other, round.letter, round.categories[place].isPerson) && isSameAnswer(other, text))
    const problem = !hasLetter ? 'letter' : isRepeat ? 'repeat' : null
    const twin = rows.find((row) => row.problem === problem && isSameAnswer(row.text, text))
    if (twin) twin.playerIds.push(id)
    else rows.push({ id, text, playerIds: [id], problem, stack: countStack(text, round.letter, isPerson) })
  }
  for (const row of rows) if (!row.problem && row.playerIds.length > 1) row.problem = 'same'
  const place = (row: WordRow) => [null, 'same', 'repeat', 'letter'].indexOf(row.problem)
  return rows.sort((a, b) => place(a) - place(b))
}

function showCategory(room: Room, index: number, tools: Tools): void {
  room.words.reviewing = index
  room.words.lookingBack = {} // everyone follows the host
  const situation = situationOf(currentRound(room).rows[index])
  // Without any answers there is nothing else to look at.
  const isTurn = situation === 'nobodyHadOne' || rollTheDice(tools.random)
  setLine(room, situation && isTurn ? pickLine(room.heckles, wordHumor.review[situation], tools.random) : null)
}

/** What there is to say about a category. */
export function situationOf(rows: WordRow[]): ReviewSituation | null {
  if (rows.length === 0) return 'nobodyHadOne'
  const playerCount = rows.flatMap((row) => row.playerIds).length
  if (playerCount === 1) return rows[0].problem ? null : 'onlyOne'
  const same = rows.filter((row) => row.problem === 'same')
  if (same.length > 0) return rows.length === 1 && playerCount >= 3 ? 'allTheSame' : 'someTheSame'
  return playerCount >= 3 && rows.every((row) => !row.problem) ? 'allDifferent' : null
}

function setLine(room: Room, line: HeckleLine | null, about: string | null = null): void {
  room.words.line = line && { ...line }
  room.words.lineAbout = about
}

/** Who may vote on a row: everyone here who didn't write it. */
function votersFor(room: Room, row: WordRow): string[] {
  return room.players.filter((player) => player.connected && !row.playerIds.includes(player.id)).map((player) => player.id)
}

/**
 * How many votes it takes: more than half of the others. In the board game the
 * writer votes too, but not when it's a tie, which comes to the same.
 */
export function votesNeeded(room: Room, row: WordRow): number {
  return Math.floor(votersFor(room, row).length / 2) + 1
}

/**
 * Who gave which thumb. A player who left takes theirs along. Only thumbs down
 * decide anything: saying nothing already means that it's fine.
 */
export function thumbsFor(room: Room, category: number, row: WordRow): Record<Thumb, string[]> {
  const voters = votersFor(room, row)
  const given = Object.entries(currentRound(room).thumbs[rowKey(category, row.id)] ?? {}).filter(([id]) => voters.includes(id))
  const whoGave = (wanted: Thumb) => given.filter(([, thumb]) => thumb === wanted).map(([id]) => id)
  return { up: whoGave('up'), down: whoGave('down') }
}

export function judgeRow(room: Room, category: number, row: WordRow): WordResult {
  const votes = thumbsFor(room, category, row).down
  const reason = row.problem ?? (votes.length >= votesNeeded(room, row) ? 'votedOut' : null)
  const ruling = currentRound(room).rulings[rowKey(category, row.id)]
  const counts = ruling ?? reason === null
  // One the host lets in may not have the letter at all, and still is a point.
  const points = !counts ? 0 : room.settings.words.stackingPoints ? Math.max(1, row.stack) : 1
  return { ...row, votes, points, reason: counts ? null : (reason ?? 'votedOut'), gotHostHelp: counts && reason !== null }
}

/** Which row is on screen with this id. */
function rowOnScreen(room: Room, rowId: unknown): WordRow | undefined {
  return room.phase === 'review' ? currentRound(room).rows[room.words.reviewing].find((row) => row.id === rowId) : undefined
}

/** The categories that have been shown: up to the one on screen, and all of them with the scores. */
function isShown(room: Room, category: number): boolean {
  if (!Number.isInteger(category) || category < 0) return false
  if (room.phase === 'scores') return category < currentRound(room).categories.length
  return room.phase === 'review' && category <= room.words.reviewing
}

/** Thumbs can change until the next round starts, also on an earlier category. */
function giveThumb(room: Room, playerId: string, { category: number, rowId, thumb }: Extract<Action, { type: 'thumb' }>, tools: Tools): void {
  const category = number - 1
  if (!isShown(room, category) || (thumb !== 'up' && thumb !== 'down' && thumb !== null)) return
  const round = currentRound(room)
  const row = round.rows[category].find((candidate) => candidate.id === rowId)
  if (!row || row.problem || !votersFor(room, row).includes(playerId)) return
  const key = rowKey(category, row.id)
  if (key in round.rulings) return // the host has decided
  const wasOut = judgeRow(room, category, row).reason !== null
  const { [playerId]: before, ...others } = round.thumbs[key] ?? {}
  if (thumb === (before ?? null)) return
  round.thumbs[key] = thumb ? { ...others, [playerId]: thumb } : others

  if (room.phase === 'review' && category === room.words.reviewing) return noteChange(room, row, wasOut, 'votedOut', tools)
  settle(room, category)
  if (room.phase === 'scores') addUp(room)
}

/** One player goes to an earlier category, while the others stay where they are. */
function lookBack(room: Room, playerId: string, number: number | null): void {
  const { lookingBack, reviewing } = room.words
  delete lookingBack[playerId]
  if (number === null || !isShown(room, number - 1)) return
  if (room.phase === 'scores' || number - 1 < reviewing) lookingBack[playerId] = number - 1
}

function rule(room: Room, rowId: unknown, counts: boolean, tools: Tools): void {
  const row = rowOnScreen(room, rowId)
  if (!row) return
  const { reviewing } = room.words
  const wasOut = judgeRow(room, reviewing, row).reason !== null
  if (wasOut !== counts) return // it already is that way
  const { rulings } = currentRound(room)
  const key = rowKey(reviewing, row.id)
  // Changing your mind gives the decision back to the rules and the voters.
  if (key in rulings) delete rulings[key]
  if ((judgeRow(room, reviewing, row).reason === null) !== counts) rulings[key] = counts
  noteChange(room, row, wasOut, 'overruled', tools)
}

/** A remark when an answer is thrown out or let back in. */
function noteChange(room: Room, row: WordRow, wasOut: boolean, situation: ReviewSituation, tools: Tools): void {
  const { reviewing, lineAbout } = room.words
  const key = rowKey(reviewing, row.id)
  const isOut = judgeRow(room, reviewing, row).reason !== null
  if (isOut === wasOut) return
  if (isOut || situation === 'overruled') setLine(room, pickLine(room.heckles, wordHumor.review[situation], tools.random), key)
  else if (lineAbout === key) setLine(room, null)
}

// ---------- Going on ----------

function goOn(room: Room, tools: Tools): void {
  const { words } = room
  const round = currentRound(room)
  if (room.phase === 'review') {
    // Now, because who is here decides how many votes it takes.
    settle(room, words.reviewing)
    if (words.reviewing + 1 < round.categories.length) showCategory(room, words.reviewing + 1, tools)
    else showScores(room, tools)
  } else if (room.phase === 'scores') {
    if (round.number < room.settings.words.rounds) startLetter(room, tools)
    else finishWordGame(room, tools)
  }
}

/** To the category before, also from the scores. */
function goBack(room: Room, tools: Tools): void {
  const { words } = room
  if (room.phase === 'scores') {
    room.phase = 'review'
    currentRound(room).points = null
    showCategory(room, words.reviewing, tools)
  } else if (room.phase === 'review' && words.reviewing > 0) showCategory(room, words.reviewing - 1, tools)
}

function settle(room: Room, category: number): void {
  const round = currentRound(room)
  round.results[category] = round.rows[category].map((row) => judgeRow(room, category, row))
}

/** What the results of a round come to for everyone. */
function addUp(room: Room): void {
  const round = currentRound(room)
  round.points = Object.fromEntries(room.players.map(({ id }) => [id, resultsOf(round, id).reduce((sum, result) => sum + result.points, 0)]))
}

export const resultsOf = (round: WordRound, playerId: string) => round.results.flat().filter((result) => result.playerIds.includes(playerId))

function showScores(room: Room, tools: Tools): void {
  const { words } = room
  const round = currentRound(room)
  addUp(room)
  words.lookingBack = {}
  room.phase = 'scores'
  setLine(room, null)
  words.personal = {}
  for (const { id } of room.players) {
    const situation = scoreSituation(round, id)
    if (situation && rollTheDice(tools.random)) words.personal[id] = pickLine(room.heckles, wordHumor.scores[situation], tools.random)
  }
}

const MATCHES_WORTH_A_REMARK = 3

function scoreSituation(round: WordRound, playerId: string): ScoreSituation | null {
  const points = Object.values(round.points!)
  const own = round.points![playerId]
  if (!round.sheets[playerId]) return null // just joined
  if (own === 0) return 'zero'
  if (points.length > 1 && own === Math.max(...points)) return 'best'
  return resultsOf(round, playerId).filter((result) => result.reason === 'same').length >= MATCHES_WORTH_A_REMARK ? 'matched' : null
}

/** Over all rounds that are finished. */
export function wordScore(room: Room, playerId: string): number {
  return room.words.rounds.reduce((sum, round) => sum + (round.points?.[playerId] ?? 0), 0)
}

function finishWordGame(room: Room, tools: Tools): void {
  const { shared, personal } = giveWordAwards(room.words.rounds, room.players.map((player) => player.id), room.hostId, tools.random)
  room.awards = shared
  room.personalAwards = personal
  room.phase = 'awards'
  room.deadline = null
}

// ---------- What players can do ----------

/** Phones can send anything, so every value is checked before it is used. `needHost` throws for anyone else. */
export function handleWordAction(room: Room, playerId: string, action: Action, needHost: () => void, tools: Tools): void {
  switch (action.type) {
    case 'sheet':
      if (room.phase === 'writing') saveSheet(room, playerId, action.answers, action.isDone === true, tools)
      return
    case 'thumb':
      giveThumb(room, playerId, action, tools)
      return
    case 'lookBack':
      lookBack(room, playerId, action.category)
      return
    case 'rule':
      needHost()
      rule(room, action.rowId, action.counts === true, tools)
      return
    case 'next':
      needHost()
      goOn(room, tools)
      return
    case 'endGame':
      needHost()
      if (room.phase === 'scores') finishWordGame(room, tools)
      return
    case 'back':
      needHost()
      goBack(room, tools)
      return
  }
}

export function changeWordSettings(settings: WordSettings, changes: Partial<WordSettings>): void {
  const { rounds, categories, seconds, stackingPoints } = changes ?? {}
  if (rounds && config.WORD_ROUNDS_CHOICES.includes(rounds)) settings.rounds = rounds
  if (categories && categories !== settings.categories && config.WORD_CATEGORIES_CHOICES.includes(categories)) {
    settings.categories = categories
    settings.seconds = config.WORD_DEFAULT_SECONDS[categories]
  }
  if (seconds && config.WORD_SECONDS_CHOICES.includes(seconds)) settings.seconds = seconds
  if (typeof stackingPoints === 'boolean') settings.stackingPoints = stackingPoints
}
