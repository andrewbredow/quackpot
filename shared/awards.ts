// The duck awards at the end of a game.
//
// Each award turns one player's game into a number ("strength"). The highest
// strength wins it. Zero means the player doesn't qualify.

import { shuffle } from './questions.ts'
import type { Award, AwardId, PlayerRecord } from './types.ts'

const TITLES: Record<AwardId, string> = {
  topDuck: 'Top Duck',
  deadDuck: 'Dead Duck',
  uglyDuckling: 'Ugly Duckling',
  luckyDuck: 'Lucky Duck',
  sittingDuck: 'Sitting Duck',
  oddDuck: 'Odd Duck',
  totalQuack: 'Total Quack',
  lameDuck: 'Lame Duck',
  ducksInARow: 'Ducks in a Row',
}

const AWARDS_SHOWN_TO_ALL = 4
const BIG_LEAD = 5
const STREAK_WORTH_SHOWING = 3

type Claim = { id: AwardId; playerId: string; strength: number; detail: string; isWeak?: boolean }

function points(count: number): string {
  return count === 1 ? '1 point' : `${count} points`
}

function average(numbers: number[]): number {
  return numbers.reduce((sum, number) => sum + number, 0) / numbers.length
}

/** The share of players who got a question (or a set of them) right. */
function shareRight(records: PlayerRecord[]): number {
  return records.filter((record) => record.correct).length / records.length
}

function comeback(id: string, mine: PlayerRecord[]): Claim | null {
  const finalRank = mine[mine.length - 1].rank
  const worstRank = Math.max(...mine.map((record) => record.rank))
  const places = worstRank - finalRank
  if (places < 1) return null
  const detail = `Climbed from ${ordinal(worstRank)} to ${ordinal(finalRank)}`
  return { id: 'uglyDuckling', playerId: id, strength: places, detail, isWeak: places < 2 }
}

function luckyOnes(id: string, history: PlayerRecord[][]): Claim | null {
  const count = history.filter(
    (round) => round.length >= 3 && shareRight(round) < 0.5 && round.some((record) => record.playerId === id && record.correct),
  ).length
  if (count === 0) return null
  const detail = count === 1 ? 'Knew one that most people missed' : `Knew ${count} that most people missed`
  return { id: 'luckyDuck', playerId: id, strength: count, detail }
}

function slowest(id: string, mine: PlayerRecord[]): Claim | null {
  const answered = mine.filter((record) => record.answered)
  if (answered.length === 0) return { id: 'sittingDuck', playerId: id, strength: 0.001, detail: 'Sat this one out', isWeak: true }
  const seconds = average(answered.map((record) => record.timeMs)) / 1000
  const detail = `Took ${seconds.toFixed(1)} seconds per answer`
  return { id: 'sittingDuck', playerId: id, strength: Math.max(seconds, 0.01), detail, isWeak: answered.length < 3 }
}

/** Best in the third of the categories that the group knew least about. */
function bestInOddCategories(id: string, mine: PlayerRecord[], history: PlayerRecord[][]): Claim | null {
  const records = history.flat()
  const categories = [...new Set(records.map((record) => record.category))]
  if (categories.length < 3) return null
  const shareRightIn = (category: string) => shareRight(records.filter((record) => record.category === category))
  const leastKnown = categories
    .sort((a, b) => shareRightIn(a) - shareRightIn(b))
    .slice(0, Math.ceil(categories.length / 3))
  const right = mine.filter((record) => record.correct && leastKnown.includes(record.category))
  if (right.length === 0) return null
  // The harder the category was for everyone, the more a right answer counts.
  const strength = right.reduce((sum, record) => sum + 1 + (1 - shareRightIn(record.category)), 0)
  const known = [...new Set(right.map((record) => record.category))].slice(0, 2).join(' and ')
  return { id: 'oddDuck', playerId: id, strength, detail: `Knew their ${known} when few others did` }
}

function biggestLostWager(id: string, mine: PlayerRecord[]): Claim | null {
  const lost = mine
    .filter((record) => record.answered && !record.correct && record.wager > 0)
    .sort((a, b) => b.wager - a.wager || a.timeMs - b.timeMs)[0]
  if (!lost) return null
  const seconds = lost.timeMs / 1000
  // The time only breaks ties, so it must stay worth less than one wager point.
  const strength = lost.wager - Math.min(seconds / 1000, 0.99)
  return { id: 'totalQuack', playerId: id, strength, detail: `Bet ${lost.wager} on a wrong answer in ${seconds.toFixed(1)} seconds` }
}

function blownLead(id: string, history: PlayerRecord[][]): Claim | null {
  const lastRecord = history[history.length - 1].find((record) => record.playerId === id)
  if (!lastRecord || lastRecord.rank === 1) return null
  const leads = history.map((round) => {
    const mine = round.find((record) => record.playerId === id)
    const others = round.filter((record) => record.playerId !== id).map((record) => record.score)
    return mine && others.length > 0 ? mine.score - Math.max(...others) : 0
  })
  const biggest = Math.max(...leads)
  if (biggest < BIG_LEAD) return null
  return { id: 'lameDuck', playerId: id, strength: biggest, detail: `Was ahead by ${biggest}, finished ${ordinal(lastRecord.rank)}` }
}

function longestStreak(id: string, mine: PlayerRecord[]): Claim | null {
  let current = 0
  let longest = 0
  for (const record of mine) {
    current = record.correct ? current + 1 : 0
    longest = Math.max(longest, current)
  }
  if (longest === 0) return null
  const detail = longest === 1 ? 'Got one right, then lost the row' : `Got ${longest} right in a row`
  return { id: 'ducksInARow', playerId: id, strength: longest, detail, isWeak: longest < STREAK_WORTH_SHOWING }
}

export function ordinal(number: number): string {
  const lastTwo = number % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${number}th`
  return `${number}${['th', 'st', 'nd', 'rd'][number % 10] ?? 'th'}`
}

function toAward({ id, detail }: Claim, playerIds: string[]): Award {
  return { id, title: TITLES[id], detail, playerIds }
}

/**
 * Works out the awards everyone sees (each for a different player) and one
 * award for each player to see on their own phone.
 */
export function giveAwards(
  history: PlayerRecord[][],
  playerIds: string[],
  random: () => number,
): { shared: Award[]; personal: Record<string, Award> } {
  const last = history[history.length - 1] ?? []
  // Someone who joined after the last question has nothing to be judged on.
  const present = playerIds.filter((id) => last.some((record) => record.playerId === id))
  const finals = last.filter((record) => present.includes(record.playerId))
  if (finals.length === 0) return { shared: [], personal: {} }

  const topScore = Math.max(...finals.map((record) => record.score))
  const lowScore = Math.min(...finals.map((record) => record.score))
  const winners = finals.filter((record) => record.score === topScore).map((record) => record.playerId)

  const claims: Claim[] = []
  for (const id of present) {
    const mine = history.flat().filter((record) => record.playerId === id)
    const { score } = finals.find((record) => record.playerId === id)!
    if (score === topScore) {
      claims.push({ id: 'topDuck', playerId: id, strength: 1, detail: `Won with ${points(score)}` })
    } else if (score === lowScore) {
      const totalTime = mine.reduce((sum, record) => sum + record.timeMs, 0)
      claims.push({ id: 'deadDuck', playerId: id, strength: 1 + totalTime / 1e9, detail: `Finished last with ${points(score)}` })
    }
    const others = [
      comeback(id, mine),
      luckyOnes(id, history),
      slowest(id, mine),
      bestInOddCategories(id, mine, history),
      biggestLostWager(id, mine),
      blownLead(id, history),
      longestStreak(id, mine),
    ]
    claims.push(...others.filter((claim) => claim !== null))
  }

  const ranked = (id: AwardId) => claims.filter((claim) => claim.id === id).sort((a, b) => b.strength - a.strength)

  // Shared awards: Top Duck, then others in random order so that every game
  // ends a bit differently. The winners have theirs, so they're out of the
  // running for the rest.
  const shared = [toAward(ranked('topDuck')[0], winners)]
  const alreadyHasOne = new Set(winners)
  const otherIds = shuffle((Object.keys(TITLES) as AwardId[]).filter((id) => id !== 'topDuck'), random)
  const give = (claim: Claim | undefined) => {
    if (!claim || claim.isWeak || alreadyHasOne.has(claim.playerId) || shared.length === AWARDS_SHOWN_TO_ALL) return
    shared.push(toAward(claim, [claim.playerId]))
    alreadyHasOne.add(claim.playerId)
  }
  for (const id of otherIds) {
    give(ranked(id).find((claim) => !winners.includes(claim.playerId)))
  }
  // If one player was best at several things, let the runners-up fill the gaps.
  for (const id of otherIds) {
    const isGiven = shared.some((award) => award.id === id)
    if (!isGiven && id !== 'deadDuck') give(ranked(id).find((claim) => !alreadyHasOne.has(claim.playerId)))
  }

  // Personal awards: the shared one if you have it, otherwise the award
  // where you came closest to the top of the group. Awards that someone else
  // was just seen winning come last.
  const personal: Record<string, Award> = {}
  for (const id of present) {
    const sharedAward = shared.find((award) => award.playerIds.includes(id))
    if (sharedAward) {
      personal[id] = sharedAward
      continue
    }
    const placeOf = (claim: Claim) => {
      const place = ranked(claim.id).findIndex((other) => other.playerId === id)
      const isTaken = shared.some((award) => award.id === claim.id)
      return place + (claim.isWeak ? 100 : 0) + (isTaken ? 1000 : 0)
    }
    const mine = claims
      .filter((claim) => claim.playerId === id)
      .map((claim) => ({ claim, place: placeOf(claim) }))
      .sort((a, b) => a.place - b.place)
    personal[id] = toAward(mine[0].claim, [id]) // everyone can at least claim Sitting Duck
  }
  return { shared, personal }
}
