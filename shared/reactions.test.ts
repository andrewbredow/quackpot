import { describe, expect, test } from 'vitest'
import { countReactions, isReaction, MOST_SHOWN, MOST_TAPS, tap, type Reaction, type Taps } from './reactions.ts'

const taps = (round: string, ...list: [answerId: string, reaction: Reaction | null][]) =>
  list.reduce<Taps | null>((soFar, [answerId, reaction]) => tap(soFar, round, answerId, reaction, 0), null)!

describe('tapping', () => {
  test('one reaction for each answer: another replaces it, null takes it back', () => {
    expect(taps('1-1', ['ann', 'quack'], ['bob', 'ha'], ['ann', 'bold']).byAnswer).toEqual({ ann: 'bold', bob: 'ha' })
    expect(taps('1-1', ['ann', 'quack'], ['ann', null]).byAnswer).toEqual({})
  })

  test('starts over with every question', () => {
    const later = tap(taps('1-1', ['ann', 'quack'], ['bob', 'ha']), '1-2', 'cat', 'really', 5)
    expect(later).toEqual({ round: '1-2', count: 1, at: 5, byAnswer: { cat: 'really' } })
  })

  test('stops after a lot of taps, until the next question', () => {
    let current: Taps | null = null
    for (let i = 0; i < MOST_TAPS; i++) current = tap(current, '1-1', 'ann', i % 2 ? 'ha' : 'quack', i)
    expect(tap(current, '1-1', 'ann', 'bold', 99)).toBeNull()
    expect(tap(current, '1-2', 'ann', 'bold', 99)).not.toBeNull()
  })

  test('only the four we know', () => {
    expect(['quack', 'really', 'ha', 'bold'].every(isReaction)).toBe(true)
    expect(['', 'boo', null, 3, {}, 'constructor'].some(isReaction)).toBe(false)
  })
})

describe('counting', () => {
  test('adds up everyone for this question only, without saying who', () => {
    const everyone = [taps('1-2', ['ann', 'quack']), taps('1-2', ['ann', 'quack'], ['bob', 'ha']), taps('1-1', ['ann', 'quack'])]
    expect(countReactions(everyone, '1-2', ['ann', 'bob'])).toEqual({ ann: [2, 0, 0, 0], bob: [0, 0, 1, 0] })
  })

  test('forgets answers that are gone, and stops at a maximum', () => {
    const everyone = Array.from({ length: 19 }, () => taps('1-1', ['ann', 'really'], ['gone', 'ha']))
    expect(countReactions(everyone, '1-1', ['ann'])).toEqual({ ann: [0, MOST_SHOWN, 0, 0] })
  })
})
