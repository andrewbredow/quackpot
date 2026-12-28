import { describe, expect, test } from 'vitest'
import { lastNamesOf } from './lastNames.ts'
import { countTypos, editDistance, isTypedAnswerRight } from './matching.ts'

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

describe('last names', () => {
  const rightPerson = (guess: string, answer: string, wrong: string[] = []) => isTypedAnswerRight(guess, answer, wrong, true)

  test.each([
    ['Lincoln', 'Abraham Lincoln'],
    ['lincon', 'Abraham Lincoln'],
    ['King', 'Martin Luther King Jr.'],
    ['van Gogh', 'Vincent van Gogh'],
    ['Gogh', 'Vincent van Gogh'],
    ['Da Vinci', 'Leonardo da Vinci'],
    ['De Niro', 'Robert De Niro'],
    ['oneal', "Shaquille O'Neal"],
    ['Abraham Lincoln', 'Abraham Lincoln'],
  ])('%s for %s', (guess, answer) => expect(rightPerson(guess, answer)).toBe(true))

  test('only when the answer is a person', () => {
    expect(right('Lincoln', 'Abraham Lincoln')).toBe(false)
    expect(right('Ocean', 'Pacific Ocean')).toBe(false)
    expect(right('War', 'Cold War')).toBe(false)
  })

  test('not a first name, nor a short name with a typo', () => {
    expect(rightPerson('Abraham', 'Abraham Lincoln')).toBe(false)
    expect(rightPerson('Les', 'Bruce Lee')).toBe(false)
  })

  test('not when a wrong option shares it, or is closer', () => {
    const wrong = ['Theodore Roosevelt', 'George Washington']
    expect(rightPerson('Roosevelt', 'Franklin Roosevelt', wrong)).toBe(false)
    expect(rightPerson('Franklin Roosevelt', 'Franklin Roosevelt', wrong)).toBe(true)
    expect(rightPerson('Bush', 'George H. W. Bush', ['George W. Bush'])).toBe(false)
    expect(rightPerson('Manet', 'Claude Monet', ['Édouard Manet'])).toBe(false)
  })

  test('the family name, also when it comes first', () => {
    expect(rightPerson('Mao', 'Mao Zedong', ['Joseph Stalin', 'Kim Il Sung'])).toBe(true)
    expect(rightPerson('Mao Zedong', 'Mao Zedong')).toBe(true)
    expect(rightPerson('Zedong', 'Mao Zedong')).toBe(false) // a first name
    expect(rightPerson('Xi', 'Xi Jinping')).toBe(true)
    expect(rightPerson('Ding', 'DING Ning (China)')).toBe(true)
    expect(rightPerson('Kim', 'Kim Jong-un', ['Xi Jinping'])).toBe(true)
    expect(rightPerson('Kim', 'Kim Jong-un', ['Kim Il Sung'])).toBe(false)
  })

  test('people with one name have no last name', () => {
    expect(['Madonna', 'Henry VIII', 'Charles XII', 'Malcolm X'].flatMap(lastNamesOf)).toEqual([])
  })
})

describe('other right answers, listed for one question', () => {
  const isRight = (guess: string, answer: string, wrong: string[], accept?: string[]) => countTypos(guess, answer, wrong, false, accept) !== null

  test.each([
    ['Canadiens', 'Montreal Canadiens', ['Chicago Blackhawks', 'Toronto Maple Leafs', 'Detroit Red Wings'], ['Canadiens']],
    ['canadians', 'Montreal Canadiens', ['Chicago Blackhawks', 'Toronto Maple Leafs', 'Detroit Red Wings'], ['Canadiens']],
    ['april 23', 'April 23rd, 1564', ['July 4th, 1409', 'September 29th, 1699', 'December 1st, 1750'], ['April 23', 'April 23rd', '23 April']],
    ['Pea plants', 'Peas', ['Cats', 'Flowers', 'Parrots'], ['Pea plants']],
    ['h20', 'H2O', ['C12H6O2', 'CO2', 'H'], ['H20']],
  ])('%s', (guess, answer, wrong, accept) => {
    expect(isRight(guess, answer, wrong)).toBe(false) // not by itself
    expect(isRight(guess, answer, wrong, accept)).toBe(true)
  })

  test('nothing else gets easier', () => {
    expect(isRight('april 24', 'April 23rd, 1564', [], ['April 23'])).toBe(false)
    expect(isRight('h30', 'H2O', [], ['H20'])).toBe(false)
    expect(isRight('flowers', 'Peas', ['Flowers'], ['Pea plants'])).toBe(false)
    expect(isRight('CO2', 'H2O', ['CO2'], ['H20'])).toBe(false)
  })
})
