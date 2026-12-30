// The rules of Quackpot. Nothing in here knows about Cloudflare, sockets or
// screens: every function takes the room, changes it, and that's all. The
// server (worker/Room.ts) calls these and tells the phones what changed.

import { giveAwards } from './awards.ts'
import * as config from './config.ts'
import { DUCKS, isDuck, nextFreeDuck, type DuckLook } from './ducks.ts'
import { currentCategory } from './groups.ts'
import type { GameId } from './games.ts'
import { heckleLobby, heckleResults, heckleSkip, noHeckles, pickCalculatingLine, startRemarks, updateRemark } from './heckles.ts'
import { dropCrumbs, giveHelpersBack, peek } from './helpers.ts'
import { humor } from './humor.ts'
import { countTypos } from './matching.ts'
import { difficultyOf, hasRatings, mixFor } from './ratings.ts'
import { countQuestions, pickFinalCategory, pickQuestion, pickRandom, shuffle } from './questions.ts'
import { DIFFICULTIES } from './types.ts'
import type { Action, Difficulty, Player, PlayerRecord, Question, Room, Settings, SettingsChanges } from './types.ts'
import { changeWordSettings, finishWordPhase, handleWordAction, isDoneWriting, noWords, startWordGame, wordScore } from './words.ts'

/** Things the rules need from outside. Tests pass in fake ones. */
export type Tools = {
  questions: Question[]
  now: () => number
  random: () => number
}

/** A mistake we can explain to the player, like joining a full room. */
export class GameError extends Error {}

export function createRoom(code: string, tools: Tools, game: GameId = 'trivia'): Room {
  return {
    code,
    game,
    phase: 'lobby',
    settings: { ...config.DEFAULT_SETTINGS, words: { ...config.DEFAULT_SETTINGS.words }, heckles: humor.heckleSettings.onByDefault },
    questionCount: countQuestions(tools.questions, config.DEFAULT_SETTINGS),
    difficultyBeforeFamily: null,
    players: [],
    hostId: null,
    hostTokens: [],
    deadline: null,
    gamesStarted: 0,
    difficultyPlan: null,
    round: null,
    helpersUsed: {},
    history: [],
    final: null,
    heckles: noHeckles(),
    awards: [],
    personalAwards: {},
    pickerId: null,
    pickerDone: false,
    askedThisGame: [],
    askedBefore: [],
    words: noWords(),
    lastActionAt: tools.now(),
  }
}

/** Fills in what a room saved by an older version of the game doesn't have yet. */
export function upgradeRoom(saved: Room, tools: Tools): Room {
  const fresh = createRoom(saved.code, tools)
  const hostToken = saved.players.find((player) => player.id === saved.hostId)?.token
  // Categories may have a new name, or be part of a bigger one.
  const rename = <Thing extends { category: string }>(thing: Thing): Thing => ({
    ...thing,
    category: currentCategory(tools.questions, thing.category) ?? thing.category,
  })
  // Whose ratings to use was up to the host once.
  const { ratings: _, ...settings } = saved.settings as Settings & { ratings?: string }
  return {
    ...fresh,
    ...saved,
    // The results used to go on by themselves.
    deadline: saved.phase === 'reveal' ? null : saved.deadline,
    // The countdown of the final used to come before the vote.
    phase: saved.phase === 'countdown' && saved.final === null && saved.history.length > 0 ? 'finalIntro' : saved.phase,
    hostTokens: saved.hostTokens ?? (hostToken ? [hostToken] : []),
    settings: rename({ ...fresh.settings, ...settings, words: { ...fresh.settings.words, ...settings.words } }),
    heckles: { ...fresh.heckles, ...saved.heckles },
    round: saved.round && { ...saved.round, peeks: saved.round.peeks ?? {}, crumbs: saved.round.crumbs ?? {}, question: rename(saved.round.question) },
    final: saved.final && rename(saved.final),
    words: { ...fresh.words, ...saved.words, rounds: (saved.words?.rounds ?? []).map((round) => ({ ...round, thumbs: round.thumbs ?? {} })) },
    history: (saved.history ?? []).map((records) => records.map(rename)),
  }
}

// ---------- Players ----------

export function findPlayer(room: Room, playerId: string): Player | undefined {
  return room.players.find((player) => player.id === playerId)
}

function isPlaying(room: Room): boolean {
  return room.phase !== 'lobby' && room.phase !== 'awards'
}

/** `wantedDuck` is the one they had last time, if they ever chose one. */
export function join(room: Room, token: string, name: string, hasPhoto: boolean, tools: Tools, wantedDuck: unknown = null): Player {
  const returning = room.players.find((player) => player.token === token)
  if (returning) {
    changeLook(room, returning.id, isDuck(wantedDuck) ? wantedDuck : returning.duck, hasPhoto)
    setConnected(room, returning.id, true, tools)
    giveHostBack(room, returning)
    return returning
  }

  if (room.players.length >= config.MAX_PLAYERS && !makeSpace(room)) {
    throw new GameError(`This room is full. ${config.MAX_PLAYERS} ducks is the limit.`)
  }

  const takenDucks = room.players.map((player) => player.duck)
  const canHaveIt = isDuck(wantedDuck) && !takenDucks.includes(wantedDuck)
  const player: Player = {
    id: Math.floor(tools.random() * 36 ** 8).toString(36).padStart(8, '0'),
    token,
    name: uniqueName(room, name),
    duck: canHaveIt ? wantedDuck : assignDuck(takenDucks, tools.random),
    hasPhoto,
    connected: true,
    disconnectedAt: null,
  }
  room.players.push(player)
  // The first one in created the room.
  if (room.hostId === null) makeHost(room, player)
  else giveHostBack(room, player)
  if (room.phase === 'lobby') heckleLobby(room.heckles, tools.random)
  return player
}

/**
 * Only in the lobby: during a game everyone keeps the look the others know them
 * by. If someone was faster with the same duck, you get the next free one.
 */
export function changeLook(room: Room, playerId: string, duck: unknown, hasPhoto: boolean): boolean {
  const player = findPlayer(room, playerId)
  if (!player || room.phase !== 'lobby' || !isDuck(duck)) return false
  const taken = room.players.filter((other) => other !== player).map((other) => other.duck)
  player.duck = taken.includes(duck) ? nextFreeDuck(duck, taken) : duck
  player.hasPhoto = hasPhoto
  return true
}

/** A random free duck, in one of the colors that the room has least of. */
export function assignDuck(taken: number[], random: () => number): number {
  const timesTaken = (look: keyof DuckLook, duck: number) => taken.filter((other) => DUCKS[other][look] === DUCKS[duck][look]).length
  const leastTaken = (ducks: number[], look: keyof DuckLook) => {
    const least = Math.min(...ducks.map((duck) => timesTaken(look, duck)))
    return ducks.filter((duck) => timesTaken(look, duck) === least)
  }
  const free = DUCKS.map((_, index) => index).filter((index) => !taken.includes(index))
  return pickRandom(leastTaken(leastTaken(free, 'body'), 'accessory'), random)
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
  // The others may have been waiting only for this player.
  if (!connected) moveOnIfEveryoneIsReady(room, tools)
}

export function removePlayer(room: Room, playerId: string, tools: Tools): void {
  room.players = room.players.filter((player) => player.id !== playerId)
  if (room.hostId === playerId) room.hostId = null
  if (room.pickerId === playerId) room.pickerId = null
  if (room.hostId === null) handOverHost(room)
  moveOnIfEveryoneIsReady(room, tools)
}

function makeHost(room: Room, player: Player): void {
  room.hostId = player.id
  if (!room.hostTokens.includes(player.token)) room.hostTokens.push(player.token)
}

function handOverHost(room: Room): void {
  const next = room.players.find((player) => player.connected && player.id !== room.hostId)
  if (next) makeHost(room, next)
  else if (!findPlayer(room, room.hostId ?? '')) {
    // Everyone else is away. Someone has to be it until one of them returns.
    if (room.players.length > 0) makeHost(room, room.players[0])
  }
}

/** Whoever was host first gets it back on returning, also after leaving. */
function giveHostBack(room: Room, player: Player): void {
  const host = findPlayer(room, room.hostId ?? '')
  const place = room.hostTokens.indexOf(player.token)
  if (host === player || place === -1) return
  if (!host || place < room.hostTokens.indexOf(host.token)) makeHost(room, player)
}

/** When the host counts as gone for good, or null while they are here. */
export function hostGoneAt(room: Room): number | null {
  const host = findPlayer(room, room.hostId ?? '')
  const someoneElseIsHere = room.players.some((player) => player.connected && player !== host)
  if (!host || host.connected || !someoneElseIsHere) return null
  return (host.disconnectedAt ?? 0) + config.HOST_GONE_MS
}

// ---------- Rounds ----------

/** The final comes after the normal questions. */
export function isFinalRound(room: Room, number: number): boolean {
  return number > room.settings.rounds
}

function startGame(room: Room, tools: Tools): void {
  room.gamesStarted++
  room.askedBefore.push(...room.askedThisGame)
  room.askedThisGame = []
  room.history = []
  room.helpersUsed = {}
  room.final = null
  room.heckles = noHeckles()
  room.awards = []
  room.personalAwards = {}
  room.pickerId = null
  room.pickerDone = false
  if (room.game === 'words') return startWordGame(room, tools)
  room.difficultyPlan = planDifficulties(room.settings, tools)
  startCountdown(room, tools)
}

/** What comes after it is only picked when it's over, so nobody can look ahead. */
function startCountdown(room: Room, tools: Tools): void {
  room.phase = 'countdown'
  room.deadline = tools.now() + config.COUNTDOWN_MS
}

/** Have all questions but the final been played? */
export function isFinalNext(room: Room): boolean {
  return room.history.length >= room.settings.rounds
}

/** A mixed game with our ratings gets a fixed share of each, in random order. */
function planDifficulties(settings: Settings, tools: Tools): Difficulty[] | null {
  if (settings.difficulty !== 'mixed' || !hasRatings(tools.questions)) return null
  const mix = mixFor(settings.rounds)
  return shuffle(
    DIFFICULTIES.flatMap((difficulty) => Array<Difficulty>(mix[difficulty]).fill(difficulty)),
    tools.random,
  )
}

function startRound(room: Room, number: number, tools: Tools): void {
  const isFinal = isFinalRound(room, number)
  const { settings } = room
  const wanted = {
    category: isFinal ? room.final!.category : settings.category,
    within: settings.category,
    difficulty: isFinal ? room.final!.difficulty! : (room.difficultyPlan?.[number - 1] ?? settings.difficulty),
    askedThisGame: room.askedThisGame,
    askedBefore: room.askedBefore,
  }
  const questionSettings = isFinal ? { ...settings, trueFalse: false } : settings
  const questionId = pickQuestion(tools.questions, questionSettings, wanted, tools.random)
  const question = tools.questions[questionId]

  room.askedThisGame.push(questionId)
  room.heckles.skipped = null
  startRemarks(room.heckles, tools.random)
  room.phase = 'question'
  room.round = {
    number,
    questionId,
    question,
    difficulty: difficultyOf(question, settings),
    options: makeOptions(question, settings, tools),
    startedAt: tools.now(),
    submissions: {},
    peeks: {},
    crumbs: {},
  }
  room.deadline = tools.now() + settings.answerSeconds * 1000
}

function makeOptions(question: Question, settings: Settings, tools: Tools): string[] | null {
  if (question.kind === 'truefalse') return ['True', 'False']
  if (settings.mode === 'typed') return null
  return shuffle([question.answer, ...question.wrong], tools.random)
}

export function wagersLeft(room: Room, playerId: string): number[] {
  const used = room.history
    .slice(0, room.settings.rounds)
    .flat()
    .filter((record) => record.playerId === playerId)
    .map((record) => record.wager)
  return config.wagersFor(room.settings.rounds).filter((wager) => !used.includes(wager))
}

/** 0 for exactly right, more for typos we let through, null for wrong. */
function checkAnswer(room: Room, answer: string): number | null {
  const { question, options } = room.round!
  if (options) return answer === question.answer ? 0 : null
  return countTypos(answer, question.answer, question.wrong, question.person, question.accept)
}

/** Answers are closed. Everyone waits a moment before the results. */
function startCalculating(room: Room, tools: Tools): void {
  room.phase = 'calculating'
  room.deadline = tools.now() + config.CALCULATING_MS
  pickCalculatingLine(room.heckles, tools.random)
}

function finishRound(room: Room, tools: Tools): void {
  const round = room.round!
  const isFinal = isFinalRound(room, round.number)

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
  room.deadline = null // the host decides when to go on
}

export function pointsFor(record: PlayerRecord, isFinal: boolean): number {
  if (record.correct) return record.wager
  return isFinal ? -record.wager : 0
}

/** Replays the whole game, so that a corrected result changes everything after it. */
function updateScores(room: Room): void {
  const scores: Record<string, number> = {}
  room.history.forEach((records, index) => {
    const isFinal = isFinalRound(room, index + 1)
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
  if (room.game === 'words') return wordScore(room, playerId)
  const last = room.history[room.history.length - 1]
  return last?.find((record) => record.playerId === playerId)?.score ?? 0
}

/** A player's score before the question whose results are on screen. */
export function scoreBefore(room: Room, playerId: string): number {
  const previous = room.history[room.history.length - 2]
  return previous?.find((record) => record.playerId === playerId)?.score ?? 0
}

function goOn(room: Room, tools: Tools): void {
  const { number } = room.round!
  const { rounds } = room.settings
  if (number < rounds) startRound(room, number + 1, tools)
  else if (number === rounds) startFinalIntro(room, tools)
  else finishGame(room, tools)
}

/** Throws the current question away and asks another. Everyone keeps their wager and helpers. */
function skipQuestion(room: Room, tools: Tools): void {
  room.history.pop()
  giveHelpersBack(room)
  startRound(room, room.round!.number, tools)
  heckleSkip(room.heckles, tools.random)
}

// ---------- The final: "The Quackpot" ----------

function startFinalIntro(room: Room, tools: Tools): void {
  room.phase = 'finalIntro'
  room.deadline = tools.now() + config.FINAL_INTRO_MS
}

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
    room.settings.rounds,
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
  if (room.phase === 'writing') return isDoneWriting(room, playerId)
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
  if (room.game === 'words') return finishWordPhase(room, tools)
  if (room.phase === 'question') startCalculating(room, tools)
  else if (room.phase === 'countdown') startRound(room, isFinalNext(room) ? room.settings.rounds + 1 : 1, tools)
  else if (room.phase === 'finalIntro') startVote(room, tools)
  else if (room.phase === 'calculating') finishRound(room, tools)
  else if (room.phase === 'vote') finishVote(room, tools)
  else if (room.phase === 'finalWager') startCountdown(room, tools)
}

/** When the current countdown ends for the server, or null if there is none. */
export function dueAt(room: Room): number | null {
  if (room.deadline === null) return null
  const phonesMaySendSomething = ['question', 'finalWager', 'writing'].includes(room.phase) || (room.phase === 'vote' && !room.final!.isClosed)
  return room.deadline + (phonesMaySendSomething ? config.GRACE_MS : 0)
}

/** Does whatever is due by now: ends a countdown, or replaces a host who left. */
export function checkClock(room: Room, tools: Tools): void {
  const due = dueAt(room)
  if (due !== null && tools.now() >= due) finishPhase(room, tools)
  const goneAt = hostGoneAt(room)
  if (goneAt !== null && tools.now() >= goneAt) handOverHost(room)
}

// ---------- What players can do ----------

/** Phones can send anything, so every value is checked before it is used. */
export function handleAction(room: Room, playerId: string, action: Action, tools: Tools): void {
  const needHost = () => {
    if (room.hostId !== playerId) throw new GameError('Only the host can do that.')
  }
  if (room.game === 'words') {
    handleWordAction(room, playerId, action, needHost, tools)
    if (action.type === 'sheet') moveOnIfEveryoneIsReady(room, tools)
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
      const { startedAt } = room.round!
      const options = room.round!.crumbs[playerId]?.options ?? room.round!.options
      const text = String(action.answer ?? '').trim()
      if (options && text && !options.includes(text)) return
      // Only typed answers have a limit; a few of the options are longer.
      const answer = options ? text : text.slice(0, config.MAX_ANSWER_LENGTH)
      const wager = wagersLeft(room, playerId).find((value) => value === action.wager) ?? null
      const timeMs = Math.min(tools.now() - startedAt, room.settings.answerSeconds * 1000)
      room.round!.submissions[playerId] = { answer, wager, timeMs }
      updateRemark(room, tools.random)
      moveOnIfEveryoneIsReady(room, tools)
      return
    }

    case 'helpers': {
      needHost()
      const player = findPlayer(room, action.playerId)
      if (player && room.phase === 'lobby') player.hasHelpers = action.isOn === true
      return
    }

    case 'peek':
      peek(room, findPlayer(room, playerId)!, action.playerId, tools.random)
      return

    case 'crumbs':
      if (room.phase === 'question') dropCrumbs(room, findPlayer(room, playerId)!, tools.random)
      return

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

    case 'vote':
      if (room.phase !== 'vote' || room.final!.isClosed || !room.final!.choices.includes(action.difficulty)) return
      room.final!.votes[playerId] = action.difficulty
      moveOnIfEveryoneIsReady(room, tools)
      return

    case 'finalWager':
      if (room.phase !== 'finalWager' || !config.finalWagersFor(room.settings.rounds).includes(action.wager)) return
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

function changeSettings(room: Room, changes: SettingsChanges, tools: Tools): void {
  const settings = room.settings
  const { rounds, mode, trueFalse, answerSeconds, category, difficulty, winnerPicks, heckles, isPublic, words } = changes ?? {}

  if ((mode === 'typed' || mode === 'choice') && mode !== settings.mode) {
    settings.mode = mode
    settings.answerSeconds = mode === 'typed' ? config.DEFAULT_TYPED_SECONDS : config.DEFAULT_CHOICE_SECONDS
  }
  if (rounds && config.ROUNDS_CHOICES.includes(rounds)) settings.rounds = rounds
  if (typeof trueFalse === 'boolean') settings.trueFalse = trueFalse
  if (answerSeconds && config.ANSWER_SECONDS_CHOICES.includes(answerSeconds)) settings.answerSeconds = answerSeconds
  if (typeof winnerPicks === 'boolean') settings.winnerPicks = winnerPicks
  if (typeof heckles === 'boolean') settings.heckles = heckles
  if (typeof isPublic === 'boolean') settings.isPublic = isPublic
  if (words) changeWordSettings(settings.words, words)

  const newCategory = currentCategory(tools.questions, category)
  if (newCategory && newCategory !== settings.category) changeCategory(room, newCategory)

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
