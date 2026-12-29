// Two helpers for players the host picks: the Peeking Duck shows someone else's
// answer, Breadcrumbs gives a hint. Players have one of each for every five
// questions, and can use one of each per question. Their names and all texts
// are in data/humor.json.

import { helpersFor } from './config.ts'
import { pickJoke } from './heckles.ts'
import { humor } from './humor.ts'
import { lastNamesOf } from './lastNames.ts'
import { isTypedAnswerRight } from './matching.ts'
import { shuffle } from './questions.ts'
import type { Helper, Player, Question, Room } from './types.ts'

const ALL_HELPERS: Helper[] = ['peek', 'crumbs']

/**
 * How the answer starts. `isLastName` if that is what it's the start of. No
 * `start` means that the answer is just one character.
 */
export type Hint = { start: string | null; isLastName: boolean }

const LETTER = /[\p{L}\p{N}]/u
const LONGEST_FOR_ONE_LETTER = 4

/** The first `count` letters or digits, with anything in between, like "3.1". */
function startOf(word: string, count: number): string {
  let start = ''
  let letters = 0
  for (const character of word) {
    if (LETTER.test(character)) letters++
    else if (letters === 0) continue // a quote or a dollar sign
    start += character
    if (letters === count) break
  }
  return start
}

export function hintFor(question: Question): Hint {
  const { answer, wrong, person, accept } = question
  const isRight = (guess: string) => isTypedAnswerRight(guess, answer, wrong, person, accept)

  // The last name, unless two people in the question have the same one.
  const lastName = person ? lastNamesOf(answer)[0] : undefined
  const isLastName = lastName !== undefined && isRight(lastName)

  const words = (isLastName ? lastName : answer).split(/\s+/).filter((word) => LETTER.test(word))
  const isArticle = /^(the|an?)$/i.test(words[0]?.replace(/[^\p{L}]/gu, '') ?? '')
  const word = (isArticle && words[1]) || words[0] || answer
  const length = [...word].filter((character) => LETTER.test(character)).length

  // Never so much that typing the hint would be enough.
  for (const count of length > LONGEST_FOR_ONE_LETTER ? [2, 1] : [1]) {
    const start = startOf(word, count)
    if (start && !isRight(start)) return { start, isLastName }
  }
  return { start: null, isLastName: false }
}

// ---------- Who has what ----------

/** The ones a player still has, each as often as they have it, or null for players without helpers. */
export function helpersLeft(room: Room, player: Player): Helper[] | null {
  if (!player.hasHelpers) return null
  // Between games everyone's are new again.
  const used = room.phase === 'lobby' || room.phase === 'awards' ? [] : (room.helpersUsed[player.id] ?? [])
  return ALL_HELPERS.flatMap((helper) => {
    const left = helpersFor(room.settings.rounds) - used.filter((other) => other === helper).length
    return Array<Helper>(Math.max(0, left)).fill(helper)
  })
}

function canUse(room: Room, player: Player, helper: Helper): boolean {
  if (room.phase !== 'question') return false
  const { submissions, peeks, crumbs } = room.round!
  const isAnswering = !(player.id in submissions)
  const isUsedNow = player.id in (helper === 'peek' ? peeks : crumbs)
  return isAnswering && !isUsedNow && Boolean(helpersLeft(room, player)?.includes(helper))
}

/** Whose answer this player can look at: everyone who has locked one in. */
export function peekIdsFor(room: Room, player: Player): string[] {
  if (!canUse(room, player, 'peek')) return []
  return room.players.filter((other) => other !== player && room.round!.submissions[other.id]?.answer).map((other) => other.id)
}

// ---------- Using them ----------

function markUsed(room: Room, player: Player, helper: Helper): void {
  room.helpersUsed[player.id] = [...(room.helpersUsed[player.id] ?? []), helper]
}

export function peek(room: Room, player: Player, targetId: unknown, random: () => number): void {
  const target = room.players.find((other) => other.id === targetId)
  if (!target || !peekIdsFor(room, player).includes(target.id)) return
  const { copied } = humor.helpers
  const joke = pickJoke(room, copied, random)
  room.round!.peeks[player.id] = {
    playerId: target.id,
    name: target.name,
    answer: room.round!.submissions[target.id].answer,
    line: pickJoke(room, humor.helpers.peek, random),
    copiedLine: { ...joke, text: joke.text.replace('{name}', player.name) },
  }
  markUsed(room, player, 'peek')
}

export function dropCrumbs(room: Room, player: Player, random: () => number): void {
  const { question, options, crumbs } = room.round!
  // Two buttons are already as easy as it gets. It isn't used up either.
  if (question.kind === 'truefalse' || !canUse(room, player, 'crumbs')) return
  const line = pickJoke(room, humor.helpers.crumbs, random)
  if (options) {
    const [kept] = shuffle(question.wrong, random)
    crumbs[player.id] = { options: options.filter((option) => option === question.answer || option === kept), hint: null, line }
  } else {
    crumbs[player.id] = { options: null, hint: hintFor(question), line }
  }
  markUsed(room, player, 'crumbs')
}

/** A skipped question doesn't count, so what was used for it comes back. */
export function giveHelpersBack(room: Room): void {
  const { peeks, crumbs } = room.round!
  const giveBack = (playerId: string, helper: Helper) => {
    const used = room.helpersUsed[playerId] ?? []
    room.helpersUsed[playerId] = used.toSpliced(used.lastIndexOf(helper), 1)
  }
  for (const playerId of Object.keys(peeks)) giveBack(playerId, 'peek')
  for (const playerId of Object.keys(crumbs)) giveBack(playerId, 'crumbs')
}
