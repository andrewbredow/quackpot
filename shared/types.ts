// The shapes of the data shared by the server and the phones.

import type { GameId } from './games.ts'
import type { HeckleState } from './heckles.ts'
import type { Hint } from './helpers.ts'
import type { AwardId, HeckleLine, StreakBadge } from './humor.ts'
import type { Reaction, ReactionCounts } from './reactions.ts'
import type { WordCategory } from './wordCategories.ts'
import type { WordAwardId } from './wordHumor.ts'
import type { Reason, WordsState } from './words.ts'

export type Difficulty = 'easy' | 'medium' | 'hard'
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']

export type Question = {
  kind: 'choice' | 'truefalse'
  difficulty: Difficulty
  category: string
  text: string
  answer: string
  wrong: string[]
  person?: boolean // the answer is a person, so a last name is enough
  originalCategory?: string // if we play it as part of a bigger one, see groups.ts
  accept?: string[] // other typed answers that are just as right
  isOmitted?: boolean // left out by us, see fixes.ts
  onlyChoice?: boolean // makes no sense when typed, see triviaApi.ts
  everyday?: { typed?: Difficulty; choice: Difficulty } // our own rating, see ratings.ts
}

/** The options of Quackronym. */
export type WordSettings = {
  rounds: number
  categories: number // in each round
  seconds: number // to fill them in
  stackingPoints: boolean // a point for every word with the letter
}

/** The options of trivia, and those that every game has. */
export type Settings = {
  rounds: number // questions before the final
  mode: 'typed' | 'choice'
  trueFalse: boolean
  answerSeconds: number
  category: string // a category name, 'mixed' or 'family'
  difficulty: Difficulty | 'mixed'
  winnerPicks: boolean // the winner picks the next game's category
  heckles: boolean
  isPublic: boolean
  words: WordSettings
}

export type Phase =
  | 'lobby'
  | 'countdown' // three, two, one: before the first question and before that of the final
  | 'question'
  | 'calculating' // answers are closed, a few seconds of suspense before the results
  | 'reveal'
  | 'finalIntro' // a moment to read what the final is
  | 'vote' // the group votes on the final question's difficulty
  | 'finalWager'
  | 'awards'
  // Only in Quackronym, which also has the lobby and the awards:
  | 'letter' // the duck lays the letter
  | 'writing'
  | 'review' // everyone's answers, one category at a time
  | 'scores' // after each round

export type Award = {
  id: AwardId | WordAwardId
  emoji: string
  title: string
  tagline: string // the joke
  detail: string // what they did
  playerIds: string[] // more than one only when players tie for Top Duck
}

// ---------- What the server remembers (never sent to phones as is) ----------

export type Player = {
  id: string // public
  token: string // secret: proves a returning phone is this player
  name: string
  duck: number // place in the list in ducks.ts
  hasPhoto: boolean
  hasHelpers?: boolean // the host turned them on, see helpers.ts
  connected: boolean
  disconnectedAt: number | null
}

export type PlayerRecord = {
  playerId: string
  connected: boolean // when the question ended
  answered: boolean
  answer: string
  correct: boolean
  typos: number // how many letters were off in an accepted typed answer
  gotHostHelp: boolean // the host changed this to right
  wager: number
  choseWager: boolean // false if time ran out and we picked for them
  timeMs: number // how long the answer took
  category: string
  score: number // total after this question
  rank: number // 1 is best
}

export type Submission = { answer: string; wager: number | null; timeMs: number }

/** What the Peeking Duck saw. The line is the joke that came with it. */
export type Peek = { playerId: string; name: string; answer: string; line: HeckleLine; copiedLine: HeckleLine }
/** In multiple choice the options that are left, or else a hint. */
export type Crumbs = { options: string[] | null; hint: Hint | null; line: HeckleLine }

export type Round = {
  number: number // from 1; the final comes after settings.rounds
  questionId: number // position in the questions list
  question: Question
  difficulty: Difficulty // by the ratings the game uses
  options: string[] | null // shuffled buttons, or null when the answer is typed
  startedAt: number
  submissions: Record<string, Submission> // by player id
  // Helpers used for this question, by the player who used them:
  peeks: Record<string, Peek>
  crumbs: Record<string, Crumbs>
}

export type FinalSetup = {
  category: string
  choices: Difficulty[]
  votes: Record<string, Difficulty>
  isClosed: boolean // everyone has voted
  wasTie: boolean
  difficulty: Difficulty | null // the result of the vote
  wagers: Record<string, number>
}

export type Room = {
  code: string
  game: GameId
  phase: Phase
  settings: Settings
  questionCount: number // how many questions fit the settings
  difficultyBeforeFamily: Settings['difficulty'] | null // to put back after the family mix
  players: Player[]
  hostId: string | null
  hostTokens: string[] // everyone who has been host, the first one first
  deadline: number | null // when the current countdown ends
  gamesStarted: number
  difficultyPlan: Difficulty[] | null // one for each question, in a mixed game with our ratings
  round: Round | null
  helpersUsed: Record<string, Helper[]> // this game, by player id
  history: PlayerRecord[][] // one list per finished question
  final: FinalSetup | null
  heckles: HeckleState
  awards: Award[]
  personalAwards: Record<string, Award>
  pickerId: string | null // who picks the next category
  pickerDone: boolean
  askedThisGame: number[]
  askedBefore: number[] // earlier games in this room
  words: WordsState // only used in Quackronym
  lastActionAt: number // when a player last did something, see IDLE_ROOM_MS
}

// ---------- What each phone is told ----------

export type PlayerView = {
  id: string
  name: string
  duck: number
  hasPhoto: boolean
  connected: boolean
  score: number
  rank: number
  isReady: boolean // has answered, voted or wagered
}

/** One of the different answers, and who gave it. */
export type AnswerRow = {
  id: string // the first player who gave it
  text: string
  playerIds: string[]
}

export type ResultView = {
  playerId: string
  answered: boolean
  answer: string
  correct: boolean
  wager: number
  points: number // really won or lost: a score never drops below zero
}

export type Helper = 'peek' | 'crumbs'

export type Thumb = 'up' | 'down'

/** An answer on screen in Quackronym, and what it's worth so far. */
export type WordRowView = AnswerRow & {
  points: number
  reason: Reason | null // why it's worth nothing
  byHost: boolean // the host decided
  gotHostHelp: boolean
  thumbs: Record<Thumb, string[]> // who gave which, in the order they did
  needed: number // thumbs down to throw it out
  canVote: boolean
}

export type WordsView = {
  letter: string
  categories: WordCategory[] // only while writing
  yourAnswers: string[]
  isDone: boolean
  review: {
    number: number
    count: number
    category: string
    rows: WordRowView[]
    blankIds: string[]
    isLookingBack: boolean // you went to an earlier one by yourself
  } | null
  line: HeckleLine | null
}

export type RoomView = {
  code: string
  game: GameId
  phase: Phase
  settings: Settings
  questionCount: number // how many questions fit the settings
  players: PlayerView[]
  hostId: string | null
  gamesStarted: number
  youId: string
  timeLeftMs: number | null
  roundNumber: number
  isFinal: boolean
  question: {
    category: string
    difficulty: Difficulty
    text: string
    options: string[] | null
    isTrueFalse: boolean
  } | null
  yourAnswer: string | null
  yourWager: number | null
  yourWagersLeft: number[]
  // Helpers. Only the host is told who has them.
  helperIds: string[] | null
  yourHelpers: Helper[] | null // those you have left, like ['peek', 'peek', 'crumbs']; null if you don't get any
  peekIds: string[] // whose answer you could look at right now
  yourPeek: Pick<Peek, 'playerId' | 'name' | 'answer' | 'line'> | null
  yourCrumbs: Pick<Crumbs, 'hint' | 'line'> | null
  copiedLines: HeckleLine[] // someone looked at your answer
  // Everyone's answers so far, but only for players who can't answer any more:
  answers: AnswerRow[] | null
  hasRemarkSpace: boolean
  remark: HeckleLine | null // about those answers
  // Only during the reveal:
  correctAnswer: string | null
  results: ResultView[] | null
  yourBadge: StreakBadge | null
  // In the lobby, after a skipped question and during the reveal:
  heckle: HeckleLine | null
  // Only around the final:
  final: {
    category: string
    choices: Difficulty[]
    votes: Record<string, Difficulty> // by player id
    wasTie: boolean
    difficulty: Difficulty | null
    voteCounts: Record<Difficulty, number> | null
  } | null
  // Only at the end:
  awards: Award[]
  yourAward: Award | null
  pickerId: string | null
  pickerDone: boolean
  words: WordsView | null // only during a game of Quackronym
}

// ---------- Messages ----------

export type SettingsChanges = Partial<Omit<Settings, 'words'>> & { words?: Partial<WordSettings> }

/** What a player can do once they are in the room. */
export type Action =
  | { type: 'settings'; settings: SettingsChanges }
  | { type: 'start' }
  | { type: 'helpers'; playerId: string; isOn: boolean }
  | { type: 'peek'; playerId: string }
  | { type: 'crumbs' }
  | { type: 'answer'; answer: string; wager: number | null }
  | { type: 'correct'; playerId: string; correct: boolean }
  | { type: 'skip' }
  | { type: 'next' }
  | { type: 'vote'; difficulty: Difficulty }
  | { type: 'finalWager'; wager: number }
  | { type: 'pickCategory'; category: string }
  | { type: 'toLobby' }
  | { type: 'remove'; playerId: string }
  | { type: 'leave' }
  // Quackronym, which also uses "next":
  | { type: 'sheet'; answers: string[]; isDone: boolean } // also sent now and then while writing
  | { type: 'thumb'; category: number; rowId: string; thumb: Thumb | null } // categories count from 1
  | { type: 'lookBack'; category: number | null } // to one the host has shown before, or null to follow the host
  | { type: 'rule'; rowId: string; counts: boolean } // the host has the last word
  | { type: 'back' }
  | { type: 'endGame' } // after a round: straight to the final scores

export type JoinMessage = { type: 'join'; token: string; name: string; photo: string | null; duck?: number | null }
/** Changing your look in the lobby. Photos are big, so only sent when it's a new one; null removes it. */
export type LookMessage = { type: 'look'; duck: number; photo?: string | null }
/** Heckling an answer. Not an Action: it changes nothing in the room. */
export type ReactMessage = { type: 'react'; answerId: string; reaction: Reaction | null }
export type ClientMessage = JoinMessage | LookMessage | ReactMessage | Action

export type ServerMessage =
  | { type: 'room'; room: RoomView; build: string }
  | { type: 'photo'; playerId: string; photo: string }
  | {
      type: 'reactions'
      counts: ReactionCounts
      yours: Record<string, Reaction>
      heard: Reaction | null // someone just heckled this player's own answer
    }
  | { type: 'error'; message: string }

/** Why the server hung up, as WebSocket close codes. The phone does not reconnect after these. */
export const CLOSE = { noRoom: 4404, full: 4429, removed: 4403, left: 4400, idle: 4410, tooMuch: 4413 } as const

export type OpenRoom = {
  code: string
  game: GameId
  hostName: string
  playerCount: number
  isPlaying: boolean
}

export type CategoryInfo = { name: string; count: number }
export type AppInfo = { needsAccessCode: boolean; categories: CategoryInfo[]; hasRatings: boolean; build: string }
