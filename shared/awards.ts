// The duck awards at the end of a game. Their names and jokes are in
// data/humor.json; this file works out who wins them.
//
// Each award turns one player's game into a number ("strength"). The highest
// strength wins it. Zero means the player doesn't qualify.

import { finalWagersFor } from './config.ts'
import { humor, type AwardId } from './humor.ts'
import { wordHumor, type WordAwardId } from './wordHumor.ts'
import { shuffle } from './questions.ts'
import type { Award, PlayerRecord } from './types.ts'

const AWARDS_SHOWN_TO_ALL = 4
const BIG_LEAD = 5
const STREAK_WORTH_SHOWING = 3
const TIMES_ASLEEP = 3 // unanswered questions for Decoy
const TIMES_HELPED = 2 // corrections for Friend of the Host

export type AnyAwardId = AwardId | WordAwardId
export type Claim = { id: AnyAwardId; playerId: string; strength: number; detail: string; isWeak?: boolean; lead?: number }

export function points(count: number): string {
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
  return { id: 'lameDuck', playerId: id, strength: biggest, lead: biggest, detail: `Was ahead by ${biggest}, finished ${ordinal(lastRecord.rank)}` }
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

/** Bet nothing on the final. Not choosing at all doesn't count. */
function chickenedOut(id: string, final: PlayerRecord | undefined, before: number): Claim | null {
  if (!final?.choseWager || final.wager !== 0) return null
  return { id: 'chicken', playerId: id, strength: 1 + before, detail: `Had ${points(before)} and bet none of them` }
}

/** Bet as much as you can on the final, and lost it. */
function boldButWrong(id: string, final: PlayerRecord | undefined, before: number, rounds: number): Claim | null {
  const most = Math.max(...finalWagersFor(rounds))
  if (!final || final.wager !== most || final.correct) return null
  return { id: 'gooseEgg', playerId: id, strength: 1 + before, detail: `Bet ${most} on the last question and missed` }
}

function worstSpelling(id: string, mine: PlayerRecord[]): Claim | null {
  const typos = Math.max(...mine.map((record) => (record.correct && !record.gotHostHelp ? record.typos : 0)))
  if (typos < 1) return null
  const letters = typos === 1 ? '1 letter' : `${typos} letters`
  return { id: 'spellQuack', playerId: id, strength: typos, detail: `Off by ${letters}, and still right` }
}

function asleep(id: string, mine: PlayerRecord[]): Claim | null {
  const count = mine.filter((record) => record.connected && !record.answered).length
  if (count < TIMES_ASLEEP) return null
  return { id: 'decoy', playerId: id, strength: count, detail: `Didn’t answer ${count} questions` }
}

function helpedByHost(id: string, mine: PlayerRecord[], hostId: string | null): Claim | null {
  const count = mine.filter((record) => record.correct && record.gotHostHelp).length
  if (count < TIMES_HELPED || id === hostId) return null
  return { id: 'friendOfTheHost', playerId: id, strength: count, detail: `The host changed ${count} answers to right` }
}

/** Big wagers lost, small wagers won: the top and bottom 30%, so 8-10 and 1-3 of ten. */
function badInvestor(id: string, normal: PlayerRecord[], rounds: number): Claim | null {
  const howMany = Math.ceil(rounds * 0.3)
  const bigLosses = normal.filter((record) => !record.correct && record.wager > rounds - howMany)
  const smallWins = normal.filter((record) => record.correct && record.wager <= howMany)
  if (bigLosses.length < 2 || smallWins.length < 2) return null
  const lost = bigLosses.reduce((sum, record) => sum + record.wager, 0)
  const won = smallWins.reduce((sum, record) => sum + record.wager, 0)
  return { id: 'financialAdviser', playerId: id, strength: lost - won / 100, detail: `Lost bets worth ${lost}, won ${won}` }
}

export function ordinal(number: number): string {
  const lastTwo = number % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${number}th`
  return `${number}${['th', 'st', 'nd', 'rd'][number % 10] ?? 'th'}`
}

function toAward({ id, detail, lead }: Claim, playerIds: string[]): Award {
  const { emoji, name, tagline } = [...humor.awards, ...wordHumor.awards].find((award) => award.id === id)!
  return { id, emoji, title: name, tagline: tagline.replace('{lead}', String(lead)), detail, playerIds }
}

/**
 * Works out the awards everyone sees (each for a different player) and one
 * award for each player to see on their own phone.
 */
export function giveAwards(
  history: PlayerRecord[][],
  playerIds: string[],
  hostId: string | null,
  rounds: number,
  random: () => number,
): { shared: Award[]; personal: Record<string, Award> } {
  const last = history[history.length - 1] ?? []
  const finalRound = history[rounds]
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
    const normal = history.slice(0, rounds).flat().filter((record) => record.playerId === id)
    const inFinal = finalRound?.find((record) => record.playerId === id)
    const scoreBefore = normal[normal.length - 1]?.score ?? 0
    const totalTime = mine.reduce((sum, record) => sum + record.timeMs, 0)
    const { score, rank } = finals.find((record) => record.playerId === id)!
    if (score === topScore) {
      claims.push({ id: 'topDuck', playerId: id, strength: 1, detail: `Won with ${points(score)}` })
    } else if (score === lowScore) {
      claims.push({ id: 'deadDuck', playerId: id, strength: 1 + totalTime / 1e9, detail: `Finished last with ${points(score)}` })
    }
    if (rank === 2 && finals.length >= 4) {
      // Players who tie for second: the faster one gets it.
      claims.push({ id: 'silverDuck', playerId: id, strength: 1 - totalTime / 1e9, detail: `Second, with ${points(score)}` })
    }
    const others = [
      comeback(id, mine),
      luckyOnes(id, history),
      slowest(id, mine),
      bestInOddCategories(id, mine, history),
      biggestLostWager(id, mine),
      blownLead(id, history),
      longestStreak(id, mine),
      chickenedOut(id, inFinal, scoreBefore),
      boldButWrong(id, inFinal, scoreBefore, rounds),
      worstSpelling(id, mine),
      asleep(id, mine),
      helpedByHost(id, mine, hostId),
      badInvestor(id, normal, rounds),
    ]
    claims.push(...others.filter((claim) => claim !== null))
  }

  // Everyone has a time; only slow ones count as an award of your own.
  const averageTime = average(claims.filter((claim) => claim.id === 'sittingDuck').map((claim) => claim.strength))
  return shareOut({
    claims,
    awardIds: humor.awards.map((award) => award.id),
    present,
    winners,
    hostId,
    scoreOf: (id) => finals.find((record) => record.playerId === id)!.score,
    isPersonal: (claim) => claim.id !== 'sittingDuck' || claim.strength > averageTime,
    random,
  })
}

type Party = {
  claims: Claim[]
  awardIds: AnyAwardId[] // which can be won, in this game
  favorites?: AnyAwardId[] // these go first, the rest in random order
  present: string[]
  winners: string[]
  hostId: string | null
  scoreOf: (playerId: string) => number
  isPersonal?: (claim: Claim) => boolean // good enough for an award of your own
  random: () => number
}

/** Hands out the awards. Every game does this the same way. */
export function shareOut({ claims, awardIds, favorites = [], present, winners, hostId, scoreOf, isPersonal = () => true, random }: Party): { shared: Award[]; personal: Record<string, Award> } {
  const ranked = (id: AnyAwardId) => claims.filter((claim) => claim.id === id).sort((a, b) => b.strength - a.strength)

  // Shared awards: Top Duck, then others in random order so that every game
  // ends a bit differently. The winners have theirs, so they're out of the
  // running for the rest.
  const shared = [toAward(ranked('topDuck')[0], winners)]
  const alreadyHasOne = new Set(winners)
  const neverShared: AnyAwardId[] = ['topDuck', 'insideJob', 'participationDuck']
  const otherIds = [...favorites, ...shuffle(awardIds.filter((id) => !neverShared.includes(id) && !favorites.includes(id)), random)]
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

  // An extra, on top of the others and right after Top Duck.
  if (hostId && winners.includes(hostId)) {
    shared.splice(1, 0, toAward({ id: 'insideJob', playerId: hostId, strength: 1, detail: 'The host won' }, [hostId]))
  }

  // Personal awards: the shared one if you have it, otherwise the award where
  // you came closest to winning, if you were in the top three. An award that
  // someone else was just seen winning is theirs. If nothing is left:
  // Participation Duck.
  const personal: Record<string, Award> = {}
  for (const id of present) {
    const sharedAward = shared.find((award) => award.playerIds.includes(id))
    if (sharedAward) {
      personal[id] = sharedAward
      continue
    }
    const placeOf = (claim: Claim) => ranked(claim.id).findIndex((other) => other.playerId === id)
    const mine = claims
      .filter((claim) => claim.playerId === id && !claim.isWeak && !shared.some((award) => award.id === claim.id))
      .filter(isPersonal)
      .filter((claim) => placeOf(claim) < 3)
      .sort((a, b) => placeOf(a) - placeOf(b))
    const participation: Claim = { id: 'participationDuck', playerId: id, strength: 0, detail: `Finished with ${points(scoreOf(id))}` }
    personal[id] = toAward(mine[0] ?? participation, [id])
  }
  return { shared, personal }
}
