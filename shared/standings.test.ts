import { expect, test } from 'vitest'
import { describeBet, describeStandings, inRankOrder } from './standings.ts'

const NAMES = ['You', 'Nana', 'Bob', 'Cat', 'Dan']
/** Your own score comes first. */
const players = (...scores: number[]) => scores.map((score, index) => ({ id: `${index}`, name: NAMES[index], score }))
const line = (...scores: number[]) => describeStandings(players(...scores), '0')

test('someone else leads', () => {
  expect(line(28, 34, 10)).toBe('Nana leads. You’re 6 points behind.')
  expect(line(33, 34)).toBe('Nana leads. You’re 1 point behind.')
  expect(line(28, 34, 34)).toBe('Nana and Bob lead. You’re 6 points behind.')
  expect(line(28, 34, 34, 34)).toBe('3 players lead. You’re 6 points behind.')
})

test('you lead, alone or together', () => {
  expect(line(34, 28, 10)).toBe('You lead by 6 points.')
  expect(line(29, 28)).toBe('You lead by 1 point.')
  expect(line(34, 34, 10)).toBe('You and Nana share the lead.')
  expect(line(34, 34, 34, 10)).toBe('You share the lead with 2 others.')
})

test('everyone has the same, or there is nobody else', () => {
  expect(line(12, 12, 12)).toBe('Everyone has 12 points.')
  expect(line(0, 0)).toBe('You both have 0 points.')
  expect(line(1)).toBe('You have 1 point.')
})

test('the order is by score, then by who joined first', () => {
  expect(inRankOrder(players(5, 9, 5, 9)).map((player) => player.name)).toEqual(['Nana', 'Cat', 'You', 'Bob'])
})

test('a bet: both outcomes, one for a bet of 0, and never below zero', () => {
  expect(describeBet(28, 10)).toBe('You’d end on 38 or 18.')
  expect(describeBet(28, 0)).toBe('You’d end on 28.')
  expect(describeBet(5, 20)).toBe('You’d end on 25 or 0.')
})
