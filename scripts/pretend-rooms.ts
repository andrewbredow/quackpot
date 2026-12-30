// Pretend rooms for checking the layout: the longest questions, 20 players.
// The rules run right here, so no server is involved.

import { finishPhase, handleAction, join, createRoom, type Tools } from '../shared/game.ts'
import { HECKLE_GROUPS, humor, REMARK_SITUATIONS, type HeckleLine } from '../shared/humor.ts'
import { needsChoices } from '../shared/questions.ts'
import type { PlayerRecord, Question, Room, RoomView, ServerMessage } from '../shared/types.ts'
import { viewFor } from '../shared/view.ts'
import { categoryGroups } from '../shared/wordCategories.ts'
import { currentRound } from '../shared/words.ts'

const NAMES = [
  'Wilhelmina W', 'Bartholomew JJ', 'Jo', 'Grandpa Joe', 'Maximiliana VI', 'Zoë', 'Uncle Rob', 'Pat', 'Christopher B', 'Alexandra Lee',
  'Kim', 'Oli', 'Priya', 'Mo', 'Tess', 'Ursula', 'Sam', 'Wolfgang Amadé', 'Lee', 'MMMMMMMMMMMMMM',
]

/** `opens` is a button that opens a window, to look at too. */
export type PretendScreen = { name: string; view: RoomView; heckles?: ServerMessage; opens?: string[] }

/** A room, with 20 players unless you say so, where `question` is being asked. You are the host. */
function roomAsking(question: Question, mode: 'typed' | 'choice', isFinal: boolean, rounds = 10, playerCount = NAMES.length): { room: Room; tools: Tools } {
  const plain: Question = { kind: 'choice', difficulty: 'easy', category: 'Art', text: 'Who?', answer: 'Me', wrong: ['a', 'b', 'c'] }
  const tools: Tools = { questions: [plain], now: () => 0, random: Math.random }
  const room = createRoom('WXYZ', tools)
  NAMES.slice(0, playerCount).forEach((name, index) => join(room, `pretend-${index}`, name, false, tools))
  room.players.forEach((player, index) => (player.id = `duck-${index}`))
  room.hostId = 'duck-0'
  room.settings.mode = mode
  room.settings.rounds = rounds
  handleAction(room, room.hostId!, { type: 'start' }, tools)
  finishPhase(room, tools) // the countdown
  const options = question.kind === 'truefalse' ? ['True', 'False'] : mode === 'choice' ? [question.answer, ...question.wrong] : null
  Object.assign(room.round!, { question, options })
  if (isFinal) {
    room.round!.number = 11
    // You are somewhere in the middle, so the list of scores has to scroll to you.
    const scores = room.players.map(({ id }, index) => ({ playerId: id, score: index === 0 ? 28 : (index * 17) % 56 }) as PlayerRecord)
    room.history = [...Array.from({ length: 9 }, () => []), scores]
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

/** Everyone else's answers, long ones, with as many heckles as can show. */
function lockedIn(question: Question, mode: 'typed' | 'choice', playerCount: number, phase: 'question' | 'calculating'): Omit<PretendScreen, 'name'> {
  const { room } = roomAsking(question, mode, false, 10, playerCount)
  const { options } = room.round!
  const typed = ['The Hunchback of Notre-Dame, the musical and not the film, by whoever wrote that one', 'Paris', 'A duck', 'Something rather long to type', 'No idea']
  const inTime = phase === 'question' && playerCount > 2 ? room.players.slice(0, -1) : room.players
  inTime.forEach((player, index) => {
    if (phase === 'question' && playerCount === 2 && index === 1) return
    const answer = options ? options[index % options.length] : (typed[index % 7] ?? `Guess ${index}`)
    room.round!.submissions[player.id] = { answer, wager: 10, timeMs: 1000 * index }
  })
  room.phase = phase
  room.heckles.calculating = [...humor.calculating].sort((a, b) => b.text.length - a.text.length)[0]
  const view = structuredClone(viewFor(room, room.hostId!, 0))
  if (playerCount > 2) {
    view.hasRemarkSpace = true
    const line = REMARK_SITUATIONS.flatMap((situation) => humor.answerRemarks[situation]).sort((a, b) => b.text.length - a.text.length)[0]
    view.remark = { ...line, text: line.text.replace('{count}', 'Seventeen') }
  }
  const others = view.answers!.filter((row) => !row.playerIds.includes(view.youId))
  return {
    view,
    heckles: { type: 'reactions', counts: Object.fromEntries(others.map((row, index) => [row.id, index === 0 ? [5, 5, 5, 5] : [index % 3, 0, 1, 0]])), yours: others[0] ? { [others[0].id]: 'ha' } : {}, heard: null },
  }
}

const LONG_ANSWER = 'The Hunchback of Notre-Dame, the musical and not the film, by whoever wrote that one'

/** You have helpers, before and after using both. */
export function withHelpers(question: Question, mode: 'typed' | 'choice', isFinal: boolean, playerCount: number, isUsed: boolean, typed = LONG_ANSWER): RoomView {
  const { room, tools } = roomAsking(question, mode, isFinal, 10, playerCount)
  const you = room.players[0]
  you.hasHelpers = true
  for (const player of room.players.slice(1)) {
    const answer = room.round!.options?.[1] ?? typed
    room.round!.submissions[player.id] = { answer, wager: 5, timeMs: 1000 }
  }
  if (isUsed) {
    handleAction(room, you.id, { type: 'peek', playerId: room.players[1].id }, tools)
    handleAction(room, you.id, { type: 'crumbs' }, tools)
  }
  return structuredClone(viewFor(room, you.id, 0))
}

/** Every phase at its fullest. */
export function fullestScreens(questions: Question[]): PretendScreen[] {
  const byLength = (list: Question[]) => [...list].sort((a, b) => b.text.length - a.text.length)
  const longestTyped = byLength(questions.filter((question) => question.kind === 'choice' && !needsChoices(question)))[0]
  const longestCategory = [...questions].sort((a, b) => b.category.length - a.category.length)[0]

  const { room, tools } = roomAsking(longestCategory, 'choice', true)
  const view = () => structuredClone(viewFor(room, room.hostId!, 0))
  const screens: PretendScreen[] = []

  // The longest category name next to the longest difficulty, with a bet.
  for (const mode of ['typed', 'choice'] as const) screens.push({ name: `final-question-${mode}`, view: showQuestion({ ...longestCategory, difficulty: 'medium' }, mode, true) })
  for (const count of [1, 2, 20]) {
    const ready = roomAsking(longestCategory, 'typed', false, 10, count).room
    ready.phase = 'countdown'
    ready.deadline = 3000
    ready.history = []
    screens.push({ name: `get-ready-${count}`, view: viewFor(ready, ready.hostId!, 0) })
    ready.history = Array.from({ length: 10 }, () => [])
    screens.push({ name: `get-ready-final-${count}`, view: viewFor(ready, ready.hostId!, 0) })
    ready.phase = 'finalIntro'
    screens.push({ name: `final-intro-${count}`, view: viewFor(ready, ready.hostId!, 0) })
  }
  const longestChoice = questions
    .filter((question) => question.kind === 'choice')
    .sort((a, b) => [b.answer, ...b.wrong].join('').length - [a.answer, ...a.wrong].join('').length)[0]
  for (const mode of ['typed', 'choice'] as const) {
    for (const isFinal of [false, true]) {
      const question = mode === 'typed' ? longestTyped : longestChoice
      const name = `helpers-${mode}${isFinal ? '-final' : ''}`
      for (const count of [2, 7, 20]) screens.push({ name: `${name}-${count}`, view: withHelpers(question, mode, isFinal, count, false), opens: ['Peeking Duck', 'Breadcrumbs'] })
      screens.push({ name: `${name}-used`, view: withHelpers(question, mode, isFinal, 20, true) })
    }
  }
  const nobodyYet = withHelpers(longestTyped, 'typed', false, 20, false)
  screens.push({ name: 'helpers-nobody-yet', view: { ...nobodyYet, peekIds: [] }, opens: ['Peeking Duck'] })
  const longestCopied = [...humor.helpers.copied.lines].sort((a, b) => b.text.length - a.text.length)[0]
  const copied = lockedIn(longestTyped, 'typed', 7, 'question').view
  screens.push({ name: 'copied', view: { ...copied, copiedLines: [{ ...longestCopied, text: longestCopied.text.replace('{name}', 'MMMMMMMMMMMMMM') }] } })

  for (const count of [2, 7, 20]) {
    for (const phase of ['question', 'calculating'] as const) {
      screens.push({ name: `locked-in-${phase}-${count}`, ...lockedIn(longestTyped, 'typed', count, phase) })
    }
    screens.push({ name: `locked-in-choice-${count}`, ...lockedIn(longestChoice, 'choice', count, 'question') })
    const few = roomAsking(longestCategory, 'choice', true, 10, count).room
    few.phase = 'vote'
    few.final!.votes = { [few.hostId!]: 'medium' }
    screens.push({ name: `vote-${count}`, view: structuredClone(viewFor(few, few.hostId!, 0)) })
    few.phase = 'finalWager'
    screens.push({ name: `final-wager-${count}`, view: structuredClone(viewFor(few, few.hostId!, 0)) })
  }

  room.phase = 'vote'
  room.final!.difficulty = null
  // All 20 have voted, most of them for the same.
  room.final!.votes = Object.fromEntries(room.players.map((player, index) => [player.id, index < 14 ? 'medium' : index < 17 ? 'easy' : 'hard']))
  screens.push({ name: 'vote', view: view() })
  room.phase = 'finalWager'
  room.final!.difficulty = 'medium'
  room.final!.votes = Object.fromEntries(room.players.map((player, index) => [player.id, (['easy', 'medium', 'hard'] as const)[index % 3]]))
  screens.push({ name: 'final-wager', view: view() })

  const long = roomAsking(longestTyped, 'typed', false)
  for (const player of long.room.players.slice(1)) {
    long.room.round!.submissions[player.id] = { answer: 'Something rather long to type', wager: 10, timeMs: 9000 }
  }
  finishPhase(long.room, long.tools) // calculating
  finishPhase(long.room, long.tools)
  const resultLine = longestLine('wrong', 'wrongTyped', 'onlyOneMissedIt', 'everybodyMissedIt', 'ranOutOfTime')
  const yourBadge = [...humor.streakBadges.wrong].sort((a, b) => b.name.length - a.name.length)[0]
  screens.push({ name: 'reveal', view: { ...viewFor(long.room, long.room.hostId!, 0), heckle: resultLine, yourBadge } })
  // Right on the final with a bet of 0, with and without heckles.
  const zeroBet = roomAsking(longestTyped, 'typed', true)
  zeroBet.room.final!.wagers = Object.fromEntries(zeroBet.room.players.map((player) => [player.id, 0]))
  handleAction(zeroBet.room, 'duck-0', { type: 'answer', answer: longestTyped.answer, wager: null }, zeroBet.tools)
  finishPhase(zeroBet.room, zeroBet.tools) // calculating
  finishPhase(zeroBet.room, zeroBet.tools)
  screens.push({ name: 'zero-bet', view: { ...viewFor(zeroBet.room, 'duck-0', 0), heckle: longestLine('rightWithZeroBet') } })
  screens.push({ name: 'zero-bet-plain', view: { ...viewFor(zeroBet.room, 'duck-0', 0), heckle: null } })
  screens.push({ name: 'skipped', view: { ...showQuestion(longestTyped, 'typed', false), heckle: longestLine('hostSkipped') } })

  room.phase = 'question'
  finishPhase(room, tools) // calculating
  finishPhase(room, tools)
  handleAction(room, room.hostId!, { type: 'next' }, tools)
  const longest = (field: 'name' | 'tagline') => [...humor.awards].sort((a, b) => b[field].length - a[field].length)[0][field]
  const yourAward = { id: 'oddDuck', emoji: '🛸', title: longest('name'), tagline: longest('tagline'), detail: 'Knew their Movies, TV & Celebrities and Sports & Board Games when few others did', playerIds: [] } as const
  screens.push({ name: 'awards', view: { ...view(), yourAward: { ...yourAward, playerIds: [] } } })
  room.phase = 'awards'
  room.settings.category = longestCategory.category
  room.pickerId = 'duck-1'
  room.pickerDone = true
  screens.push({ name: 'awards-picked', view: view() })
  room.pickerId = 'duck-0'
  screens.push({ name: 'awards-picker', view: view() })
  room.phase = 'lobby'
  room.gamesStarted = 0
  room.players.forEach((player, index) => (player.hasHelpers = index % 3 === 0))
  screens.push({ name: 'lobby', view: { ...view(), heckle: longestLine('waitingInLobby') }, opens: ['7 players'] })
  room.hostId = 'duck-1'
  screens.push({ name: 'lobby-guest', view: structuredClone(viewFor(room, 'duck-0', 0)) })
  return screens
}

/** Quackronym at its fullest: twelve of the longest categories and answers, and 20 players. */
export function fullestWordScreens(playerCount = NAMES.length): PretendScreen[] {
  const tools: Tools = { questions: [], now: () => 0, random: Math.random }
  const room = createRoom('WXYZ', tools, 'words')
  NAMES.slice(0, playerCount).forEach((name, index) => join(room, `pretend-${index}`, name, false, tools))
  room.players.forEach((player, index) => (player.id = `duck-${index}`))
  room.hostId = 'duck-0'
  const screens: PretendScreen[] = []
  const show = (name: string, youId = 'duck-0', heckles?: ServerMessage) => screens.push({ name: `words-${name}-${playerCount}`, view: structuredClone(viewFor(room, youId, 0)), heckles })
  const act = (index: number, action: Parameters<typeof handleAction>[2]) => handleAction(room, `duck-${index}`, action, tools)

  show('lobby')
  show('lobby-guest', 'duck-1')
  act(0, { type: 'start' })
  const round = currentRound(room)
  round.letter = 'W'
  const longest = Object.values(categoryGroups).flat().sort((a, b) => b.length - a.length)
  round.categories = round.categories.map((_, index) => ({ text: longest[index], isPerson: false }))
  show('letter')
  finishPhase(room, tools)
  show('writing')
  const typed = ['Wonderfully wild and wobbly waterfowl', 'Waffles', 'waffle', 'Nothing with that letter at all, sorry!!', 'W', 'Wool', 'Wombat']
  for (let index = 0; index < playerCount - 1; index++) {
    act(index, { type: 'sheet', answers: round.categories.map((_, place) => (place % 4 === 3 ? '' : place === 0 ? (typed[index % 9] ?? `Word ${index}`) : typed[(index + place) % 7])), isDone: true })
  }
  show('written')
  act(playerCount - 1, { type: 'sheet', answers: [], isDone: true })
  const rows = round.rows[0]
  for (let index = 1; index < playerCount; index++) act(index, { type: 'thumb', category: 1, rowId: rows[0].id, thumb: index % 2 ? 'down' : 'up' })
  show('review', 'duck-0', { type: 'reactions', counts: Object.fromEntries(rows.map((row, index) => [row.id, index < 2 ? [5, 5, 5, 5] : [0, index % 3, 0, 1]])), yours: {}, heard: null })
  show('review-guest', 'duck-1')
  for (let index = 0; index < 3; index++) act(0, { type: 'next' })
  show('review-nobody')
  while (room.phase === 'review') act(0, { type: 'next' })
  show('scores')
  round.number = room.settings.words.rounds
  act(0, { type: 'next' })
  show('awards')
  return screens
}
