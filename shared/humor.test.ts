import { describe, expect, test } from 'vitest'
import { findHumorMistakes, humor, type Humor } from './humor.ts'

test('data/humor.json has no mistakes', () => {
  expect(findHumorMistakes(humor)).toEqual([])
})

describe('a mistake is explained by naming the entry', () => {
  const broken = (breakIt: (file: Humor) => void) => {
    const file = structuredClone(humor)
    breakIt(file)
    return findHumorMistakes(file).join('\n')
  }

  test('a heckle that is too long', () => {
    const text = 'x'.repeat(61)
    expect(broken((file) => (file.heckles.wrong[1].text = text))).toBe(`heckles, wrong, number 2: "${text}" is 61 characters, 60 is the most that fits`)
  })
  test('a badge name that is too long', () => {
    expect(broken((file) => (file.streakBadges.wrong[0].name = 'y'.repeat(29)))).toContain('streakBadges, wrong, number 1:')
  })
  test('a missing emoji', () => {
    expect(broken((file) => (file.awards[3].emoji = ''))).toBe('awards, luckyDuck: "emoji" is missing or empty')
  })
  test('a misspelled id', () => {
    const mistakes = broken((file) => ((file.awards[0] as { id: string }).id = 'topDuk'))
    expect(mistakes).toContain('"topDuck" is missing')
    expect(mistakes).toContain('awards, topDuk: the game has no award with this id')
  })
  test('an empty group, two badges for one streak, a placeholder in the wrong place', () => {
    expect(broken((file) => (file.heckles.hostSkipped = []))).toBe('heckles, hostSkipped: needs a list with at least one entry')
    expect(broken((file) => (file.streakBadges.right[1].streak = 3))).toContain('already a badge for a streak of 3')
    expect(broken((file) => (file.heckles.wrong[0].text = 'You lost {lead}.'))).toContain('heckles, wrong, number 1: {lead} is only filled in under')
    expect(broken((file) => (file.heckles.wrong[0].text = 'Bye, {wager}.'))).toContain('{wager} is only filled in under "heckles, wrongWithTopWager"')
    expect(broken((file) => (file.heckles.wrong[0].text = 'Hi {nickname}.'))).toContain("the game doesn't know {nickname}")
  })
  test('a file with nothing in it', () => {
    expect(findHumorMistakes({}).length).toBeGreaterThan(5)
  })
})
