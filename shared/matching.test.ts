import { describe, expect, test } from 'vitest'
import { editDistance, isTypedAnswerRight } from './matching.ts'

const right = (guess: string, answer: string, wrong: string[] = []) => isTypedAnswerRight(guess, answer, wrong)

describe('accepts', () => {
  test.each([
    ['duran duran', 'Duran Duran'],
    ['beatles', 'The Beatles'],
    ['A tale of two cities', 'Tale of Two Cities'],
    ['pokemon', 'Pokémon'],
    ['lucio', 'Lúcio'],
    ['smorrebrod', 'Smørrebrød'],
    ['spiderman', 'Spider-Man'],
    ['dont stop believin', "Don't Stop Believin'"],
    ['Simon and Garfunkel', 'Simon & Garfunkel'],
    ['daddy', 'Daddy.'],
    ['Leonardo di Caprio', 'Leonardo DiCaprio'],
    ['seven', '7'],
    ['1000', '1,000'],
    ['world war 2', 'World War II'],
    ['bubbles', 'Bubbles (2016)'],
    ['50', '50 years'],
    ['cats', 'Cat'],
    ['a', 'A'],
    ['the the', 'The The'],
  ])('%s for %s', (guess, answer) => expect(right(guess, answer)).toBe(true))

  test('small typos in longer answers', () => {
    expect(right('Austrlia', 'Australia')).toBe(true)
    expect(right('Shakespere', 'Shakespeare')).toBe(true)
    expect(right('Pairs', 'Paris')).toBe(true)
  })
})

describe('refuses', () => {
  test.each([
    ['', 'Paris'],
    ['...', 'Paris'],
    ['London', 'Paris'],
    ['cot', 'Cat'],
    ['1967', '1968'],
    ['8', '7'],
    ['1.5', '15'],
    ['Apollo 13', 'Apollo 11'],
    ['Apollo', 'Apollo 11'],
    ['World War I', 'World War II'],
    ['Henry VII', 'Henry VIII'],
    ['2 years', '50 years'],
  ])('%s for %s', (guess, answer) => expect(right(guess, answer)).toBe(false))

  test('a guess that is as close to a wrong option', () => {
    expect(right('Iraq', 'Iran', ['Iraq', 'Oman'])).toBe(false)
    expect(right('Austria', 'Australia', ['Austria'])).toBe(false)
    expect(right('Slovania', 'Slovakia', ['Slovenia'])).toBe(false)
    expect(right('5', '5 years', ['5 months', '5 days'])).toBe(false)
  })

  test('but the exact answer always counts', () => {
    expect(right('Iran', 'Iran', ['Iraq'])).toBe(true)
  })
})

test('editDistance counts a swap as one edit', () => {
  expect(editDistance('pairs', 'paris')).toBe(1)
  expect(editDistance('kitten', 'sitting')).toBe(3)
})
