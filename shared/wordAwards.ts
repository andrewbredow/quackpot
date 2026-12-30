// The awards of Quackronym. Their jokes are in data/word-humor.json, and those
// it shares with trivia in data/humor.json. See awards.ts for how they are shared out.

import { points, shareOut, type AnyAwardId, type Claim } from './awards.ts'
import type { Award } from './types.ts'
import { WORD_AWARD_IDS, wordHumor } from './wordHumor.ts'
import { hasWordFrom } from './wordMatching.ts'
import type { WordResult, WordRound } from './words.ts'

const SHARED_WITH_TRIVIA: AnyAwardId[] = ['topDuck', 'deadDuck', 'silverDuck', 'insideJob', 'friendOfTheHost', 'participationDuck']
/** The ones people talk about afterwards. */
const FAVORITES: AnyAwardId[] = ['duckingProfane', 'pottyMouth', 'dirtyMind']
const FEWEST_MATCHES = 3
const FEWEST_VOTES_CAST = 3
const LONG_ANSWER = 18 // characters
const SPARE_MS = 500
const BLANK_SHARE = 0.25 // of all categories

const andMore = (answers: string[]) => (answers.length > 1 ? ` and ${answers.length - 1} more like it` : '')
const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`

export function giveWordAwards(
  rounds: WordRound[],
  playerIds: string[],
  hostId: string | null,
  random: () => number,
): { shared: Award[]; personal: Record<string, Award> } {
  // Someone who joined after the last round has nothing to be judged on.
  const present = playerIds.filter((id) => rounds.some((round) => id in round.sheets))
  if (present.length === 0) return { shared: [], personal: {} }

  const scoreOf = (id: string) => rounds.reduce((sum, round) => sum + (round.points?.[id] ?? 0), 0)
  const scores = present.map(scoreOf)
  const [topScore, lowScore] = [Math.max(...scores), Math.min(...scores)]
  const winners = present.filter((id) => scoreOf(id) === topScore)

  const everyRow = rounds.flatMap((round) => round.results.flat())
  const firstDone = rounds.map(whoWasFirst)

  const claims: Claim[] = []
  for (const id of present) {
    const score = scoreOf(id)
    const claim = (award: AnyAwardId, strength: number, fewest: number, detail: string) => {
      if (strength > 0) claims.push({ id: award, playerId: id, strength, detail, isWeak: strength < fewest })
    }
    if (score === topScore) claim('topDuck', 1, 1, `Won with ${points(score)}`)
    else if (score === lowScore) claim('deadDuck', 1, 1, `Finished last with ${points(score)}`)
    if (present.length >= 4 && scores.filter((other) => other > score).length === 1) claim('silverDuck', 1, 1, `Second, with ${points(score)}`)

    const mine = everyRow.filter((row) => row.playerIds.includes(id))
    const countOf = (isIt: (row: WordResult) => boolean) => mine.filter(isIt).length

    const { potty, swears, dirty } = wordHumor.awardWords
    const said = (list: string[]) => mine.filter((row) => hasWordFrom(row.text, list)).map((row) => row.text)
    const profane = said(swears)
    claim('duckingProfane', profane.length, 1, profane.length === 1 ? 'Wrote something we won’t repeat' : `Wrote ${profane.length} things we won’t repeat`)
    // The others quote the answer, so not one that also has a swear in it.
    const quotable = (list: string[]) => said(list).filter((text) => !profane.includes(text))
    const toilet = quotable(potty)
    claim('pottyMouth', toilet.length, 1, `Wrote “${toilet[0]}”${andMore(toilet)}`)
    const suspicious = quotable(dirty)
    claim('dirtyMind', suspicious.length, 1, `Wrote “${suspicious[0]}”${andMore(suspicious)}`)

    const matches = countOf((row) => row.reason === 'same')
    claim('birdsOfAFeather', matches, FEWEST_MATCHES, `${count(matches, 'answer')} that others had too`)

    const out = countOf((row) => row.reason === 'votedOut')
    claim('fowlPlay', out, 2, `${count(out, 'answer')} thrown out`)

    const survived = mine.filter((row) => row.points > 0).reduce((sum, row) => sum + row.votes.length, 0)
    claim('offADucksBack', survived, 2, `${count(survived, 'thumb')} down on answers that counted`)

    // Three words in one answer beat two answers with two.
    const extra = mine.reduce((sum, row) => sum + Math.max(0, row.points - 1), 0)
    claim('tongueTwister', extra, 2, `Stacked up ${count(extra, 'extra point')}`)

    const wrongLetters = countOf((row) => row.reason === 'letter')
    claim('alphabetSoup', wrongLetters, 2, `${count(wrongLetters, 'answer')} with the wrong letter`)

    // Someone whose phone was off didn't leave anything blank on purpose.
    const played = rounds.filter((round) => id in round.sheets && !round.away.includes(id))
    const asked = played.reduce((sum, round) => sum + round.categories.length, 0)
    const blanks = asked - played.reduce((sum, round) => sum + round.rows.flat().filter((row) => row.playerIds.includes(id)).length, 0)
    claim('emptyNest', blanks, asked * BLANK_SHARE, `Left ${blanks} of ${asked} blank`)

    const alone = rounds.flatMap((round) => round.results).filter((rows) => {
      const scoring = rows.filter((row) => row.points > 0).flatMap((row) => row.playerIds)
      return scoring.length === 1 && scoring[0] === id
    }).length
    if (present.length >= 3) claim('rareBird', alone, 2, `The only one with points in ${count(alone, 'category', 'categories')}`)

    const first = firstDone.filter((firstId) => firstId === id).length
    if (present.length >= 3) claim('earlyBird', first, 1, first === rounds.length && first > 1 ? 'First to finish, every round' : `First to finish in ${count(first, 'round')}`)

    const cast = everyRow.filter((row) => row.votes.includes(id)).length
    claim('grumpyGoose', cast, FEWEST_VOTES_CAST, `Thumbs down for ${count(cast, 'answer')}`)

    const longest = mine.filter((row) => row.points > 0 && !profane.includes(row.text)).map((row) => row.text).sort((a, b) => b.length - a.length)[0] ?? ''
    claim('longBill', longest.length, LONG_ANSWER, `“${longest}”`)

    const helped = countOf((row) => row.gotHostHelp)
    if (id !== hostId) claim('friendOfTheHost', helped, 2, `The host saved ${count(helped, 'answer')}`)
  }
  return shareOut({ claims, awardIds: [...SHARED_WITH_TRIVIA, ...WORD_AWARD_IDS], favorites: FAVORITES, present, winners, hostId, scoreOf, random })
}

/** Phones also hand in what they have when the time is up. That isn't finishing first. */
function whoWasFirst(round: WordRound): string | null {
  const done = Object.entries(round.sheets).filter(([, sheet]) => sheet.doneAt !== null && sheet.doneAt < round.endsAt - SPARE_MS && sheet.answers.some(Boolean))
  if (done.length < 2) return null
  return done.sort(([, a], [, b]) => a.doneAt! - b.doneAt!)[0][0]
}
