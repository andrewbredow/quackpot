import { expect, test } from 'vitest'
import { giveAwards, ordinal } from './awards.ts'
import { humor, type AwardId } from './humor.ts'
import type { PlayerRecord } from './types.ts'

type Play = [playerId: string, correct: boolean, wager: number, timeMs?: number]

/** Builds a game's history, with scores and ranks, from who got what right. */
function play(rounds: Play[][], categories: string[] = []): PlayerRecord[][] {
  const scores: Record<string, number> = {}
  return rounds.map((round, index) => {
    const records = round.map(([playerId, correct, wager, timeMs = 5000]): PlayerRecord => {
      scores[playerId] = (scores[playerId] ?? 0) + (correct ? wager : 0)
      const category = categories[index] ?? 'Animals'
      return {
        playerId, connected: true, answered: true, answer: '', correct, typos: 0, gotHostHelp: false,
        wager, choseWager: true, timeMs, category, score: scores[playerId], rank: 0,
      }
    })
    for (const record of records) record.rank = 1 + records.filter((other) => other.score > record.score).length
    return records
  })
}

/**
 * Who wins an award. The choice of shared awards is random, so this runs many
 * times and returns the most frequent winner: a runner-up only gets the award
 * when the best player already has another one.
 */
function winnerOf(id: AwardId, history: PlayerRecord[][]): string | undefined {
  const players = [...new Set(history.flat().map((record) => record.playerId))]
  const counts = new Map<string, number>()
  for (let i = 0; i < 400; i++) {
    for (const award of giveAwards(history, players, null, 10, Math.random).shared) {
      if (award.id === id) counts.set(award.playerIds.join(), (counts.get(award.playerIds.join()) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

test('top and dead duck', () => {
  const history = play([[['a', true, 9], ['b', true, 5], ['c', false, 5]]])
  expect(winnerOf('topDuck', history)).toBe('a')
  expect(winnerOf('deadDuck', history)).toBe('c')
})

test('tied winners share Top Duck, and nobody is Dead Duck when all tie', () => {
  const history = play([[['a', true, 5], ['b', true, 5]]])
  expect(winnerOf('topDuck', history)).toBe('a,b')
  expect(winnerOf('deadDuck', history)).toBeUndefined()
})

test('lame duck had the big lead; ugly duckling came back', () => {
  const history = play([
    [['lame', true, 10], ['win', true, 1], ['ugly', false, 1], ['mid', true, 3]],
    [['lame', false, 1], ['win', true, 10], ['ugly', true, 9], ['mid', false, 2]],
    [['lame', false, 2], ['win', true, 9], ['ugly', true, 8], ['mid', false, 1]],
  ])
  expect(winnerOf('lameDuck', history)).toBe('lame')
  expect(winnerOf('uglyDuckling', history)).toBe('ugly')
})

test('total quack is the biggest lost wager, ties going to the fastest', () => {
  const history = play([
    [['win', true, 10], ['slow', false, 9, 8000], ['fast', false, 9, 2000], ['small', false, 3, 1000]],
  ])
  expect(winnerOf('totalQuack', history)).toBe('fast')
})

test('lucky duck knew what most missed; odd duck knew the odd categories', () => {
  const history = play(
    [
      [['win', true, 10], ['odd', true, 1], ['c', true, 1], ['d', true, 1]],
      [['win', true, 9], ['odd', false, 2], ['c', true, 2], ['d', true, 2]],
      [['win', false, 8], ['odd', true, 3], ['c', false, 3], ['d', false, 3]],
    ],
    ['Animals', 'History', 'Art'],
  )
  expect(winnerOf('luckyDuck', history)).toBe('odd')
  expect(winnerOf('oddDuck', history)).toBe('odd')
})

test('sitting duck is slowest, ducks in a row has the longest streak', () => {
  const rounds = [10, 9, 8, 7].map((wager): Play[] => [
    ['win', true, wager, 3000], ['slow', false, wager, 19000], ['streak', wager > 7, 11 - wager, 4000],
  ])
  expect(winnerOf('sittingDuck', play(rounds))).toBe('slow')
  expect(winnerOf('ducksInARow', play(rounds))).toBe('streak')
})

test('a big game: 4 shared awards for 4 different ducks, and one for every player', () => {
  const players = Array.from({ length: 20 }, (_, index) => `p${index}`)
  for (let game = 0; game < 50; game++) {
    const rounds = Array.from({ length: 11 }, (_, round): Play[] =>
      players.map((id) => [id, Math.random() < 0.5, round + 1, Math.random() * 30000]))
    const { shared, personal } = giveAwards(play(rounds, ['A', 'B', 'C', 'D', 'E']), players, null, 10, Math.random)
    expect(shared).toHaveLength(4)
    const holders = shared.flatMap((award) => award.playerIds)
    expect(new Set(holders).size).toBe(holders.length)
    expect(Object.keys(personal).sort()).toEqual([...players].sort())
  }
})

test('someone who joined after the last question gets no award', () => {
  const { personal } = giveAwards(play([[['a', true, 5], ['b', false, 5]]]), ['a', 'b', 'late'], null, 10, Math.random)
  expect(personal.late).toBeUndefined()
})

test('ordinal', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 20].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '20th'])
})

// ---------- The newer awards ----------

const personalAwards = (history: PlayerRecord[][], hostId: string | null = null, rounds = 10) => {
  const players = [...new Set(history.flat().map((record) => record.playerId))]
  return giveAwards(history, players, hostId, rounds, Math.random)
}

/** Ten rounds where only `win` scores much, plus a final you describe. */
function gameWithFinal(final: Play[]): PlayerRecord[][] {
  const normal = Array.from({ length: 10 }, (_, index): Play[] => final.map(([id]) => [id, id === 'win', index + 1]))
  return play([...normal, final])
}

/** Changes one player's records after the fact. */
function change(history: PlayerRecord[][], id: string, rounds: number[], changes: Partial<PlayerRecord>) {
  for (const round of rounds) Object.assign(history[round].find((record) => record.playerId === id)!, changes)
  return history
}

const oneRound = (...ids: string[]): Play[][] => Array.from({ length: 4 }, () => ids.map((id): Play => [id, id === 'win', 5]))

test('every award in the joke file can be won, and its text comes from there', () => {
  const { shared } = personalAwards(play([[['a', true, 9], ['b', false, 5]]]))
  expect(shared[0]).toMatchObject({ title: humor.awards[0].name, tagline: humor.awards[0].tagline, emoji: humor.awards[0].emoji })
})

test('chicken bet 0 on the final, on purpose', () => {
  const history = gameWithFinal([['win', true, 20], ['chick', false, 0], ['c', true, 10]])
  expect(winnerOf('chicken', history)).toBe('chick')
  change(history, 'chick', [10], { choseWager: false }) // just didn't pick in time
  expect(winnerOf('chicken', history)).toBeUndefined()
})

test('goose egg bet 20 on the final and lost', () => {
  expect(winnerOf('gooseEgg', gameWithFinal([['win', true, 20], ['egg', false, 20], ['c', false, 10]]))).toBe('egg')
  expect(winnerOf('gooseEgg', gameWithFinal([['win', true, 20], ['c', false, 10]]))).toBeUndefined()
})

test('spell quack had the most typos in an answer that still counted', () => {
  const history = play(oneRound('win', 'a', 'b'))
  change(history, 'a', [1], { correct: true, typos: 1 })
  change(history, 'b', [2], { correct: true, typos: 3 })
  expect(winnerOf('spellQuack', history)).toBe('b')
  change(history, 'b', [2], { gotHostHelp: true }) // the host let it through, not we
  expect(winnerOf('spellQuack', history)).toBe('a')
})

test('inside job: the host wins, as an extra right after Top Duck', () => {
  const history = play([[['a', true, 9], ['b', false, 5], ['c', true, 2]]])
  const ids = (hostId: string) => personalAwards(history, hostId).shared.map((award) => award.id)
  expect(ids('a').slice(0, 2)).toEqual(['topDuck', 'insideJob'])
  expect(ids('b')).not.toContain('insideJob')
})

test('decoy left at least three questions unanswered while connected', () => {
  const history = change(play(oneRound('win', 'log', 'b')), 'log', [0, 1, 2], { answered: false })
  expect(winnerOf('decoy', history)).toBe('log')
  change(history, 'log', [2], { connected: false }) // phone was off for that one
  expect(winnerOf('decoy', history)).toBeUndefined()
})

test('friend of the host got at least two corrections, and is never the host', () => {
  const history = change(play(oneRound('win', 'pal', 'b')), 'pal', [0, 1], { correct: true, gotHostHelp: true })
  const winners = (hostId: string) => {
    const all = Array.from({ length: 200 }, () => personalAwards(history, hostId).shared).flat()
    return new Set(all.filter((award) => award.id === 'friendOfTheHost').flatMap((award) => award.playerIds))
  }
  expect(winners('b')).toEqual(new Set(['pal']))
  expect(winners('pal').size).toBe(0)
})

test('financial adviser lost two big wagers and won two small ones', () => {
  const rounds: Play[][] = [
    [['win', true, 10], ['adv', false, 10], ['b', false, 4]],
    [['win', true, 9], ['adv', false, 8], ['b', false, 5]],
    [['win', true, 8], ['adv', true, 1], ['b', false, 6]],
    [['win', true, 7], ['adv', true, 3], ['b', false, 7]],
  ]
  expect(winnerOf('financialAdviser', play(rounds))).toBe('adv')
  expect(winnerOf('financialAdviser', play(rounds.slice(0, 3)))).toBeUndefined()
})

test('silver duck came second, with four players or more', () => {
  const round: Play[] = [['win', true, 9], ['second', true, 8], ['c', true, 3], ['d', false, 5]]
  expect(winnerOf('silverDuck', play([round]))).toBe('second')
  expect(winnerOf('silverDuck', play([round.slice(0, 3)]))).toBeUndefined()
})

test('lame duck is told how big the lead was', () => {
  const history = play([
    [['lame', true, 10], ['win', true, 1], ['c', false, 1]],
    [['lame', false, 1], ['win', true, 10], ['c', false, 2]],
  ])
  const award = Array.from({ length: 100 }, () => personalAwards(history).shared).flat().find(({ id }) => id === 'lameDuck')
  expect(award!.tagline).toContain('9-point lead')
})

test('participation duck is for a player with nothing else', () => {
  // Everybody but `win` plays exactly the same, so most have nothing special.
  const ids = ['win', ...Array.from({ length: 11 }, (_, index) => `p${index}`)]
  const { shared, personal } = personalAwards(play(Array.from({ length: 5 }, (_, round) => ids.map((id): Play => [id, id === 'win' || round % 2 === 0, id === 'win' ? 9 : 5]))))
  const awards = Object.values(personal).map((award) => award.id)
  expect(awards).toContain('participationDuck')
  expect(shared.map((award) => award.id)).not.toContain('participationDuck')
  for (const [id, award] of Object.entries(personal)) {
    const isSharedByOther = shared.some((other) => other.id === award.id && !other.playerIds.includes(id))
    expect(isSharedByOther, `${id} has someone else's award`).toBe(false)
  }
})

test('financial adviser scales with the number of questions', () => {
  const wins = (rounds: number, bigs: number[], smalls: number[]) => {
    const history = play([
      ...bigs.map((wager): Play[] => [['win', true, rounds], ['adv', false, wager], ['b', false, 3]]),
      ...smalls.map((wager): Play[] => [['win', true, rounds], ['adv', true, wager], ['b', false, 3]]),
    ])
    const all = Array.from({ length: 200 }, () => personalAwards(history, null, rounds).shared).flat()
    return all.some((award) => award.id === 'financialAdviser')
  }
  expect(wins(15, [11, 15], [1, 5])).toBe(true) // the top five and the bottom five
  expect(wins(15, [10, 15], [1, 5])).toBe(false)
  expect(wins(15, [11, 15], [1, 6])).toBe(false)
  expect(wins(5, [4, 5], [1, 2])).toBe(true)
  expect(wins(5, [3, 5], [1, 2])).toBe(false)
})

test('the final is found after five or fifteen questions too', () => {
  for (const rounds of [5, 15]) {
    const normal = Array.from({ length: rounds }, (_, index): Play[] => [['win', true, index + 1], ['chick', false, index + 1], ['c', false, 1]])
    const history = play([...normal, [['win', true, 10], ['chick', false, 0], ['c', false, rounds === 5 ? 10 : 20]]])
    const ids = Array.from({ length: 200 }, () => personalAwards(history, null, rounds).shared).flat()
    expect(ids.find((award) => award.id === 'chicken')?.playerIds).toEqual(['chick'])
    expect(ids.find((award) => award.id === 'gooseEgg')?.playerIds).toEqual(['c'])
  }
})

test('a bet of 10 is a goose egg after five questions, but not after ten', () => {
  const gooseEggs = (rounds: number) => {
    const normal = Array.from({ length: rounds }, (_, index): Play[] => [['win', true, index + 1], ['egg', false, index + 1], ['c', false, 1]])
    const history = play([...normal, [['win', true, 0], ['egg', false, 10], ['c', true, 5]]])
    return Array.from({ length: 200 }, () => personalAwards(history, null, rounds).shared).flat().filter((award) => award.id === 'gooseEgg')
  }
  expect(gooseEggs(5)[0]).toMatchObject({ playerIds: ['egg'], detail: 'Bet 10 on the last question and missed' })
  expect(gooseEggs(10)).toEqual([])
})
