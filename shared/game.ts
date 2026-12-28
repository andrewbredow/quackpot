// The rules of Quackpot. Nothing in here knows about Cloudflare, sockets or
// screens: every function takes the room, changes it, and that's all. The
// server (worker/Room.ts) calls these and tells the phones what changed.

import { giveAwards } from './awards.ts'
import * as config from './config.ts'
import { DUCKS } from './ducks.ts'
import { heckleLobby, heckleResults, heckleSkip, noHeckles, pickCalculatingLine } from './heckles.ts'
import { humor } from './humor.ts'
import { countTypos } from './matching.ts'
import { countQuestions, pickFinalCategory, pickQuestion, pickRandom, shuffle } from './questions.ts'
import { DIFFICULTIES } from './types.ts'
import type { Action, Difficulty, Player, PlayerRecord, Question, Room, Settings } from './types.ts'

/** Things the rules need from outside. Tests pass in fake ones. */
export type Tools = {
  questions: Question[]
  now: () => number
  random: () => number
}

/** A mistake we can explain to the player, like joining a full room. */
export class GameError extends Error {}

export function createRoom(code: string, tools: Tools): Room {
  return {
    code,
    phase: 'lobby',
    settings: { ...config.DEFAULT_SETTINGS, heckles: humor.heckleSettings.onByDefault },
    questionCount: countQuestions(tools.questions, config.DEFAULT_SETTINGS),
    difficultyBeforeFamily: null,
    players: [],
    hostId: null,
    hostTokens: [],
    deadline: null,
    isOnHold: false,
    gamesStarted: 0,
    round: null,
    history: [],
    final: null,
    heckles: noHeckles(),
    awards: [],
    personalAwards: {},
    pickerId: null,
    pickerDone: false,
    askedThisGame: [],
    askedBefore: [],
  }
}

/** Fills in what a room saved by an older version of the game doesn't have yet. */
export function upgradeRoom(saved: Room, tools: Tools): Room {
  const fresh = createRoom(saved.code, tools)
  const hostToken = saved.players.find((player) => player.id === saved.hostId)?.token
  return {
    ...fresh,
    ...saved,
    hostTokens: saved.hostTokens ?? (hostToken ? [hostToken] : []),
    settings: { ...fresh.settings, ...saved.settings },
  }
}

// ---------- Players ----------

export function findPlayer(room: Room, playerId: string): Player | undefined {
  return room.players.find((player) => player.id === playerId)
}

function isPlaying(room: Room): boolean {
  return room.phase !== 'lobby' && room.phase !== 'awards'
}

export function join(room: Room, token: string, name: string, hasPhoto: boolean, tools: Tools): Player {
  const returning = room.players.find((player) => player.token === token)
  if (returning) {
    returning.hasPhoto = hasPhoto
    setConnected(room, returning.id, true, tools)
    giveHostBack(room, returning, tools)
    return returning
  }

  if (room.players.length >= config.MAX_PLAYERS && !makeSpace(room)) {
    throw new GameError(`This room is full. ${config.MAX_PLAYERS} ducks is the limit.`)
  }

  const takenDucks = room.players.map((player) => player.duck)
  const freeDucks = DUCKS.map((_, index) => index).filter((index) => !takenDucks.includes(index))
  const player: Player = {
    id: Math.floor(tools.random() * 36 ** 8).toString(36).padStart(8, '0'),
    token,
    name: uniqueName(room, name),
    duck: pickRandom(freeDucks, tools.random),
    hasPhoto,
    connected: true,
    disconnectedAt: null,
  }
  room.players.push(player)
  // The first one in created the room.
  if (room.hostId === null) makeHost(room, player, tools)
  else giveHostBack(room, player, tools)
  if (room.phase === 'reveal' && room.deadline === null) startAutoNext(room, tools)
  if (room.phase === 'lobby') heckleLobby(room.heckles, tools.random)
  return player
}

function uniqueName(room: Room, wanted: string): string {
  const name = wanted.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, config.MAX_NAME_LENGTH).trim() || 'Mystery Duck'
  const isTaken = (candidate: string) =>
    room.players.some((player) => player.name.toLowerCase() === candidate.toLowerCase())
  if (!isTaken(name)) return name
  let number = 2
  while (isTaken(`${name} ${number}`)) number++
  return `${name} ${number}`
}

/** Between games, a full room can drop the player who has been gone longest. */
function makeSpace(room: Room): boolean {
  if (isPlaying(room)) return false
  const gone = room.players
    .filter((player) => !player.connected && player.id !== room.hostId)
    .sort((a, b) => (a.disconnectedAt ?? 0) - (b.disconnectedAt ?? 0))
  if (gone.length === 0) return false
  room.players = room.players.filter((player) => player !== gone[0])
  return true
}

export function setConnected(room: Room, playerId: string, connected: boolean, tools: Tools): void {
  const player = findPlayer(room, playerId)
  if (!player || player.connected === connected) return
  player.connected = connected
  player.disconnectedAt = connected ? null : tools.now()
  // Nobody was here, so the results were waiting.
  if (connected && room.phase === 'reveal' && room.deadline === null) startAutoNext(room, tools)
  // The others may have been waiting only for this player.
  if (!connected) moveOnIfEveryoneIsReady(room, tools)
}

export function removePlayer(room: Room, playerId: string, tools: Tools): void {
  room.players = room.players.filter((player) => player.id !== playerId)
  if (room.hostId === playerId) room.hostId = null
  if (room.pickerId === playerId) room.pickerId = null
  if (room.hostId === null) handOverHost(room, tools)
  moveOnIfEveryoneIsReady(room, tools)
}

function makeHost(room: Room, player: Player, tools: Tools): void {
  room.hostId = player.id
  if (!room.hostTokens.includes(player.token)) room.hostTokens.push(player.token)
  // The old host may have pressed Wait and walked away.
  if (room.phase === 'reveal') {
    room.isOnHold = false
    startAutoNext(room, tools)
  }
}

function handOverHost(room: Room, tools: Tools): void {
  const next = room.players.find((player) => player.connected && player.id !== room.hostId)
  if (next) makeHost(room, next, tools)
  else if (!findPlayer(room, room.hostId ?? '')) {
    // Everyone else is away. Someone has to be it until one of them returns.
    if (room.players.length > 0) makeHost(room, room.players[0], tools)
  }
}

/** Whoever was host first gets it back on returning, also after leaving. */
function giveHostBack(room: Room, player: Player, tools: Tools): void {
  const host = findPlayer(room, room.hostId ?? '')
  const place = room.hostTokens.indexOf(player.token)
  if (host === player || place === -1) return
  if (!host || place < room.hostTokens.indexOf(host.token)) makeHost(room, player, tools)
}

/** When the host counts as gone for good, or null while they are here. */
export function hostGoneAt(room: Room): number | null {
  const host = findPlayer(room, room.hostId ?? '')
  const someoneElseIsHere = room.players.some((player) => player.connected && player !== host)
  if (!host || host.connected || !someoneElseIsHere) return null
  return (host.disconnectedAt ?? 0) + config.HOST_GONE_MS
}

// ---------- Rounds ----------

function startGame(room: Room, tools: Tools): void {
  room.gamesStarted++
  room.askedBefore.push(...room.askedThisGame)
  room.askedThisGame = []
  room.history = []
  room.final = null
  room.heckles = noHeckles()
  room.awards = []
  room.personalAwards = {}
  room.pickerId = null
  room.pickerDone = false
  startRound(room, 1, tools)
}

function startRound(room: Room, number: number, tools: Tools): void {
  const isFinal = number === config.FINAL_ROUND
  const { settings } = room
  const wanted = {
    category: isFinal ? room.final!.category : settings.category,
    difficulty: isFinal ? room.final!.difficulty! : settings.difficulty,
    askedThisGame: room.askedThisGame,
    askedBefore: room.askedBefore,
  }
  const questionSettings = isFinal ? { ...settings, trueFalse: false } : settings
  const questionId = pickQuestion(tools.questions, questionSettings, wanted, tools.random)
  const question = tools.questions[questionId]

  room.askedThisGame.push(questionId)
  room.heckles.skipped = null
  room.phase = 'question'
  room.round = { number, questionId, question, options: makeOptions(question, settings, tools), startedAt: tools.now(), submissions: {} }
  room.deadline = tools.now() + settings.answerSeconds * 1000
}

function makeOptions(question: Question, settings: Settings, tools: Tools): string[] | null {
  if (question.kind === 'truefalse') return ['True', 'False']
  if (settings.mode === 'typed') return null
  return shuffle([question.answer, ...question.wrong], tools.random)
}

export function wagersLeft(room: Room, playerId: string): number[] {
  const used = room.history
    .slice(0, config.NORMAL_ROUNDS)
    .flat()
    .filter((record) => record.playerId === playerId)
    .map((record) => record.wager)
  return config.WAGERS.filter((wager) => !used.includes(wager))
}

/** 0 for exactly right, more for typos we let through, null for wrong. */
function checkAnswer(room: Room, answer: string): number | null {
  const { question, options } = room.round!
  if (options) return answer === question.answer ? 0 : null
  return countTypos(answer, question.answer, question.wrong, question.person)
}

/** Answers are closed. Everyone waits a moment before the results. */
function startCalculating(room: Room, tools: Tools): void {
  room.phase = 'calculating'
  room.deadline = tools.now() + config.CALCULATING_MS
  pickCalculatingLine(room.heckles, tools.random)
}

function finishRound(room: Room, tools: Tools): void {
  const round = room.round!
  const isFinal = round.number === config.FINAL_ROUND

  const records = room.players.map((player): PlayerRecord => {
    const submission = round.submissions[player.id]
    const answered = Boolean(submission?.answer)
    const typos = answered ? checkAnswer(room, submission.answer) : null
    // No answer (or no wager picked in time) uses up the lowest wager.
    const normalWager = (answered && submission.wager) || wagersLeft(room, player.id)[0]
    return {
      playerId: player.id,
      connected: player.connected,
      answered,
      answer: submission?.answer ?? '',
      correct: typos !== null,
      typos: typos ?? 0,
      gotHostHelp: false,
      wager: isFinal ? (room.final!.wagers[player.id] ?? 0) : normalWager,
      choseWager: isFinal ? player.id in room.final!.wagers : Boolean(submission?.wager),
      timeMs: submission?.timeMs ?? room.settings.answerSeconds * 1000,
      category: round.question.category,
      score: 0,
      rank: 0,
    }
  })
  room.history.push(records)
  updateScores(room)
  heckleResults(room, true, tools.random)
  room.phase = 'reveal'
  room.isOnHold = false
  startAutoNext(room, tools)
}

/** The host decides when to go on, but a sleepy host shouldn't stop the game. */
function startAutoNext(room: Room, tools: Tools): void {
  if (!room.isOnHold) room.deadline = tools.now() + config.AUTO_NEXT_MS
}

export function pointsFor(record: PlayerRecord, isFinal: boolean): number {
  if (record.correct) return record.wager
  return isFinal ? -record.wager : 0
}

/** Replays the whole game, so that a corrected result changes everything after it. */
function updateScores(room: Room): void {
  const scores: Record<string, number> = {}
  room.history.forEach((records, index) => {
    const isFinal = index + 1 === config.FINAL_ROUND
    for (const record of records) {
      record.score = Math.max(0, (scores[record.playerId] ?? 0) + pointsFor(record, isFinal))
      scores[record.playerId] = record.score
    }
    for (const record of records) {
      record.rank = 1 + records.filter((other) => other.score > record.score).length
    }
  })
}

export function currentScore(room: Room, playerId: string): number {
  const last = room.history[room.history.length - 1]
  return last?.find((record) => record.playerId === playerId)?.score ?? 0
}

function goOn(room: Room, tools: Tools): void {
  const { number } = room.round!
  if (number < config.NORMAL_ROUNDS) startRound(room, number + 1, tools)
  else if (number === config.NORMAL_ROUNDS) startVote(room, tools)
  else finishGame(room, tools)
}

/** Throws the current question away and asks another. Everyone keeps their wager. */
function skipQuestion(room: Room, tools: Tools): void {
  room.history.pop()
  startRound(room, room.round!.number, tools)
  heckleSkip(room.heckles, tools.random)
}

// ---------- The final: "The Quackpot" ----------

function startVote(room: Room, tools: Tools): void {
  const { category, choices } = pickFinalCategory(tools.questions, room.settings, room.askedThisGame, tools.random)
  room.final = { category, choices, votes: {}, isClosed: false, wasTie: false, difficulty: null, wagers: {} }
  room.phase = 'vote'
  room.deadline = tools.now() + config.VOTE_SECONDS * 1000
}

export function countVotes(votes: Record<string, Difficulty>): Record<Difficulty, number> {
  const counts = { easy: 0, medium: 0, hard: 0 }
  for (const difficulty of Object.values(votes)) counts[difficulty]++
  return counts
}

function finishVote(room: Room, tools: Tools): void {
  const final = room.final!
  const counts = countVotes(final.votes)
  const most = Math.max(...final.choices.map((difficulty) => counts[difficulty]))
  const favorites = final.choices.filter((difficulty) => counts[difficulty] === most)
  final.wasTie = most > 0 && favorites.length > 1
  final.difficulty = pickRandom(favorites, tools.random)
  room.phase = 'finalWager'
  room.deadline = tools.now() + config.FINAL_WAGER_SECONDS * 1000
}

function finishGame(room: Room, tools: Tools): void {
  const { shared, personal } = giveAwards(
    room.history,
    room.players.map((player) => player.id),
    room.hostId,
    tools.random,
  )
  room.awards = shared
  room.personalAwards = personal
  room.phase = 'awards'
  room.deadline = null
  const winners = (shared[0]?.playerIds ?? []).filter((id) => findPlayer(room, id)?.connected)
  room.pickerId = room.settings.winnerPicks && winners.length > 0 ? pickRandom(winners, tools.random) : null
  room.pickerDone = false
}

// ---------- Moving on ----------

/** Has this player done what the current screen asks for? */
export function isReady(room: Room, playerId: string): boolean {
  if (room.phase === 'question') return playerId in room.round!.submissions
  if (room.phase === 'vote') return playerId in room.final!.votes
  if (room.phase === 'finalWager') return playerId in room.final!.wagers
  return false
}

function moveOnIfEveryoneIsReady(room: Room, tools: Tools): void {
  if (room.deadline === null) return
  const here = room.players.filter((player) => player.connected)
  if (here.length === 0 || !here.every((player) => isReady(room, player.id))) return
  if (room.phase !== 'vote') return finishPhase(room, tools)
  // Let everyone see the last vote.
  if (room.final!.isClosed) return
  room.final!.isClosed = true
  room.deadline = tools.now() + config.VOTE_HOLD_MS
}

/** Ends the current countdown. */
export function finishPhase(room: Room, tools: Tools): void {
  if (room.phase === 'question') startCalculating(room, tools)
  else if (room.phase === 'calculating') finishRound(room, tools)
  else if (room.phase === 'reveal') goOn(room, tools)
  else if (room.phase === 'vote') finishVote(room, tools)
  else if (room.phase === 'finalWager') startRound(room, config.FINAL_ROUND, tools)
}

/** When the current countdown ends for the server, or null if there is none. */
export function dueAt(room: Room): number | null {
  if (room.deadline === null) return null
  const phonesMaySendSomething = room.phase === 'question' || room.phase === 'finalWager' || (room.phase === 'vote' && !room.final!.isClosed)
  return room.deadline + (phonesMaySendSomething ? config.GRACE_MS : 0)
}

/** Does whatever is due by now: ends a countdown, or replaces a host who left. */
export function checkClock(room: Room, tools: Tools): void {
  const due = dueAt(room)
  if (due !== null && tools.now() >= due) {
    const isNobodyHere = room.players.every((player) => !player.connected)
    // Don't play on without anyone. setConnected starts the countdown again.
    if (room.phase === 'reveal' && isNobodyHere) room.deadline = null
    else finishPhase(room, tools)
  }
  const goneAt = hostGoneAt(room)
  if (goneAt !== null && tools.now() >= goneAt) handOverHost(room, tools)
}

// ---------- What players can do ----------

/** Phones can send anything, so every value is checked before it is used. */
export function handleAction(room: Room, playerId: string, action: Action, tools: Tools): void {
  const needHost = () => {
    if (room.hostId !== playerId) throw new GameError('Only the host can do that.')
  }

  switch (action.type) {
    case 'settings':
      needHost()
      if (room.phase === 'lobby') changeSettings(room, action.settings, tools)
      return

    case 'start':
      needHost()
      if (!isPlaying(room)) startGame(room, tools)
      return

    case 'answer': {
      if (room.phase !== 'question' || isReady(room, playerId)) return
      const answer = String(action.answer ?? '').trim().slice(0, config.MAX_ANSWER_LENGTH)
      const { options, startedAt } = room.round!
      if (options && answer && !options.includes(answer)) return
      const wager = wagersLeft(room, playerId).find((value) => value === action.wager) ?? null
      const timeMs = Math.min(tools.now() - startedAt, room.settings.answerSeconds * 1000)
      room.round!.submissions[playerId] = { answer, wager, timeMs }
      moveOnIfEveryoneIsReady(room, tools)
      return
    }

    case 'correct': {
      needHost()
      if (room.phase !== 'reveal') return
      const records = room.history[room.history.length - 1]
      const record = records.find((candidate) => candidate.playerId === action.playerId)
      if (!record) return
      const isRight = action.correct === true
      if (isRight === record.correct) return
      record.correct = isRight
      // Undoing a change isn't help, and hosts can't be their own friend.
      const wasRight = record.answered && checkAnswer(room, record.answer) !== null
      record.gotHostHelp = isRight && !wasRight && record.playerId !== room.hostId
      updateScores(room)
      heckleResults(room, false, tools.random)
      startAutoNext(room, tools) // time to look at the change
      return
    }

    case 'skip':
      needHost()
      if (room.phase === 'reveal') skipQuestion(room, tools)
      return

    case 'next':
      needHost()
      if (room.phase === 'reveal') goOn(room, tools)
      return

    case 'wait':
      needHost()
      if (room.phase !== 'reveal') return
      room.isOnHold = true
      room.deadline = null
      return

    case 'vote':
      if (room.phase !== 'vote' || room.final!.isClosed || !room.final!.choices.includes(action.difficulty)) return
      room.final!.votes[playerId] = action.difficulty
      moveOnIfEveryoneIsReady(room, tools)
      return

    case 'finalWager':
      if (room.phase !== 'finalWager' || !config.FINAL_WAGERS.includes(action.wager)) return
      room.final!.wagers[playerId] = action.wager
      moveOnIfEveryoneIsReady(room, tools)
      return

    case 'pickCategory':
      if (room.phase !== 'awards' || room.pickerId !== playerId) return
      changeSettings(room, { category: action.category }, tools)
      room.pickerDone = true
      return

    case 'toLobby':
      needHost()
      if (room.phase !== 'awards') return
      room.phase = 'lobby'
      room.heckles.lobby = null
      heckleLobby(room.heckles, tools.random)
      return

    case 'remove':
      needHost()
      if (action.playerId !== playerId) removePlayer(room, action.playerId, tools)
      return

    case 'leave':
      removePlayer(room, playerId, tools)
      return
  }
}

function changeSettings(room: Room, changes: Partial<Settings>, tools: Tools): void {
  const settings = room.settings
  const { mode, trueFalse, answerSeconds, category, difficulty, winnerPicks, heckles, isPublic } = changes ?? {}

  if ((mode === 'typed' || mode === 'choice') && mode !== settings.mode) {
    settings.mode = mode
    settings.answerSeconds = mode === 'typed' ? config.DEFAULT_TYPED_SECONDS : config.DEFAULT_CHOICE_SECONDS
  }
  if (typeof trueFalse === 'boolean') settings.trueFalse = trueFalse
  if (answerSeconds && config.ANSWER_SECONDS_CHOICES.includes(answerSeconds)) settings.answerSeconds = answerSeconds
  if (typeof winnerPicks === 'boolean') settings.winnerPicks = winnerPicks
  if (typeof heckles === 'boolean') settings.heckles = heckles
  if (typeof isPublic === 'boolean') settings.isPublic = isPublic

  const isKnownCategory =
    category === config.MIXED ||
    category === config.FAMILY ||
    tools.questions.some((question) => question.category === category)
  if (category && isKnownCategory && category !== settings.category) changeCategory(room, category)

  // After the category, so that a difficulty picked by hand always wins.
  if (difficulty === 'mixed' || DIFFICULTIES.includes(difficulty as Difficulty)) {
    settings.difficulty = difficulty!
    room.difficultyBeforeFamily = null
  }

  room.questionCount = countQuestions(tools.questions, settings)
}

/** The family mix starts on easy. Leaving it puts the old difficulty back. */
function changeCategory(room: Room, category: string): void {
  const { settings } = room
  if (category === config.FAMILY) {
    room.difficultyBeforeFamily = settings.difficulty
    settings.difficulty = 'easy'
  } else if (room.difficultyBeforeFamily) {
    settings.difficulty = room.difficultyBeforeFamily
    room.difficultyBeforeFamily = null
  }
  settings.category = category
}
