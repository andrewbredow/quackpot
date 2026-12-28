import { expect, test } from 'vitest'
import { giveAwards, ordinal } from './awards.ts'
import type { AwardId, PlayerRecord } from './types.ts'

type Play = [playerId: string, correct: boolean, wager: number, timeMs?: number]

/** Builds a game's history, with scores and ranks, from who got what right. */
function play(rounds: Play[][], categories: string[] = []): PlayerRecord[][] {
  const scores: Record<string, number> = {}
  return rounds.map((round, index) => {
    const records = round.map(([playerId, correct, wager, timeMs = 5000]): PlayerRecord => {
      scores[playerId] = (scores[playerId] ?? 0) + (correct ? wager : 0)
      const category = categories[index] ?? 'Animals'
      return { playerId, answered: true, answer: '', correct, wager, timeMs, category, score: scores[playerId], rank: 0 }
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
    for (const award of giveAwards(history, players, Math.random).shared) {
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
    const { shared, personal } = giveAwards(play(rounds, ['A', 'B', 'C', 'D', 'E']), players, Math.random)
    expect(shared).toHaveLength(4)
    const holders = shared.flatMap((award) => award.playerIds)
    expect(new Set(holders).size).toBe(holders.length)
    expect(Object.keys(personal).sort()).toEqual([...players].sort())
  }
})

test('someone who joined after the last question gets no award', () => {
  const { personal } = giveAwards(play([[['a', true, 5], ['b', false, 5]]]), ['a', 'b', 'late'], Math.random)
  expect(personal.late).toBeUndefined()
})

test('ordinal', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 20].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '20th'])
})
