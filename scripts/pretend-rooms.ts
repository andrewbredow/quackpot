// Pretend rooms for checking the layout: the longest questions, 20 players.
// The rules run right here, so no server is involved.

import { finishPhase, handleAction, join, createRoom, type Tools } from '../shared/game.ts'
import { HECKLE_GROUPS, humor, type HeckleLine } from '../shared/humor.ts'
import { needsChoices } from '../shared/questions.ts'
import type { Question, Room, RoomView } from '../shared/types.ts'
import { viewFor } from '../shared/view.ts'

const NAMES = [
  'Wilhelmina W', 'Bartholomew JJ', 'Jo', 'Grandpa Joe', 'Maximiliana VI', 'Zoë', 'Uncle Rob', 'Pat', 'Christopher B', 'Alexandra Lee',
  'Kim', 'Oli', 'Priya', 'Mo', 'Tess', 'Ursula', 'Sam', 'Wolfgang Amadé', 'Lee', 'MMMMMMMMMMMMMM',
]

export type PretendScreen = { name: string; view: RoomView; canScroll: boolean }

/** A room with 20 players where `question` is being asked. You are the host. */
function roomAsking(question: Question, mode: 'typed' | 'choice', isFinal: boolean, rounds = 10): { room: Room; tools: Tools } {
  const plain: Question = { kind: 'choice', difficulty: 'easy', category: 'Art', text: 'Who?', answer: 'Me', wrong: ['a', 'b', 'c'] }
  const tools: Tools = { questions: [plain], now: () => 0, random: Math.random }
  const room = createRoom('WXYZ', tools)
  NAMES.forEach((name, index) => join(room, `pretend-${index}`, name, false, tools))
  room.players.forEach((player, index) => (player.id = `duck-${index}`))
  room.hostId = 'duck-0'
  room.settings.mode = mode
  room.settings.rounds = rounds
  handleAction(room, room.hostId!, { type: 'start' }, tools)
  const options = question.kind === 'truefalse' ? ['True', 'False'] : mode === 'choice' ? [question.answer, ...question.wrong] : null
  Object.assign(room.round!, { question, options })
  if (isFinal) {
    room.round!.number = 11
    room.history = Array.from({ length: 10 }, () => [])
    room.final = { category: question.category, choices: ['easy', 'medium', 'hard'], votes: {}, isClosed: false, wasTie: true, difficulty: question.difficulty, wagers: { [room.hostId!]: 20 } }
  }
  return { room, tools }
}

export function showQuestion(question: Question, mode: 'typed' | 'choice', isFinal: boolean, rounds = 10): RoomView {
  const { room } = roomAsking(question, mode, isFinal, rounds)
  return viewFor(room, room.hostId!, 0)
}

/** The longest joke that can show up in a place. */
function longestLine(...groups: (typeof HECKLE_GROUPS)[number][]): HeckleLine {
  return groups.flatMap((group) => humor.heckles[group]).sort((a, b) => b.text.length - a.text.length)[0]
}

/** Every phase at its fullest. */
export function fullestScreens(questions: Question[]): PretendScreen[] {
  const byLength = (list: Question[]) => [...list].sort((a, b) => b.text.length - a.text.length)
  const longestTyped = byLength(questions.filter((question) => question.kind === 'choice' && !needsChoices(question)))[0]
  const longestCategory = [...questions].sort((a, b) => b.category.length - a.category.length)[0]

  const { room, tools } = roomAsking(longestCategory, 'choice', true)
  const view = () => structuredClone(viewFor(room, room.hostId!, 0))
  const screens: PretendScreen[] = []

  room.phase = 'vote'
  room.final!.difficulty = null
  // All 20 have voted, most of them for the same.
  room.final!.votes = Object.fromEntries(room.players.map((player, index) => [player.id, index < 14 ? 'medium' : index < 17 ? 'easy' : 'hard']))
  screens.push({ name: 'vote', view: view(), canScroll: false })
  room.phase = 'finalWager'
  room.final!.difficulty = 'medium'
  room.final!.votes = Object.fromEntries(room.players.map((player, index) => [player.id, (['easy', 'medium', 'hard'] as const)[index % 3]]))
  const longestWait = [...humor.calculating].sort((a, b) => b.text.length - a.text.length)[0]
  screens.push({ name: 'calculating', view: { ...showQuestion(longestTyped, 'typed', false), phase: 'calculating', yourAnswer: 'My rather long answer to this question', yourWager: 10, heckle: longestWait }, canScroll: false })
  screens.push({ name: 'final-wager', view: view(), canScroll: false })

  const long = roomAsking(longestTyped, 'typed', false)
  for (const player of long.room.players.slice(1)) {
    long.room.round!.submissions[player.id] = { answer: 'Something rather long to type', wager: 10, timeMs: 9000 }
  }
  finishPhase(long.room, long.tools) // calculating
  finishPhase(long.room, long.tools)
  const resultLine = longestLine('wrong', 'wrongTyped', 'onlyOneMissedIt', 'everybodyMissedIt', 'ranOutOfTime')
  const yourBadge = [...humor.streakBadges.wrong].sort((a, b) => b.name.length - a.name.length)[0]
  screens.push({ name: 'reveal', view: { ...viewFor(long.room, long.room.hostId!, 0), heckle: resultLine, yourBadge }, canScroll: true })
  // Right on the final with a bet of 0, with and without heckles.
  const zeroBet = roomAsking(longestTyped, 'typed', true)
  zeroBet.room.final!.wagers = Object.fromEntries(zeroBet.room.players.map((player) => [player.id, 0]))
  handleAction(zeroBet.room, 'duck-0', { type: 'answer', answer: longestTyped.answer, wager: null }, zeroBet.tools)
  finishPhase(zeroBet.room, zeroBet.tools) // calculating
  finishPhase(zeroBet.room, zeroBet.tools)
  screens.push({ name: 'zero-bet', view: { ...viewFor(zeroBet.room, 'duck-0', 0), heckle: longestLine('rightWithZeroBet') }, canScroll: true })
  screens.push({ name: 'zero-bet-plain', view: { ...viewFor(zeroBet.room, 'duck-0', 0), heckle: null }, canScroll: true })
  screens.push({ name: 'skipped', view: { ...showQuestion(longestTyped, 'typed', false), heckle: longestLine('hostSkipped') }, canScroll: false })

  room.phase = 'question'
  finishPhase(room, tools) // calculating
  finishPhase(room, tools)
  handleAction(room, room.hostId!, { type: 'next' }, tools)
  const longest = (field: 'name' | 'tagline') => [...humor.awards].sort((a, b) => b[field].length - a[field].length)[0][field]
  const yourAward = { id: 'oddDuck', emoji: '🛸', title: longest('name'), tagline: longest('tagline'), detail: 'Knew their Japanese Anime & Manga and Cartoon & Animations when few others did', playerIds: [] } as const
  screens.push({ name: 'awards', view: { ...view(), yourAward: { ...yourAward, playerIds: [] } }, canScroll: true })
  room.phase = 'lobby'
  room.gamesStarted = 0
  screens.push({ name: 'lobby', view: { ...view(), heckle: longestLine('waitingInLobby') }, canScroll: true })
  return screens
}
