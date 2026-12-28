// Adds questions from The Trivia API to data/the-trivia-api/questions.json.
//
//   npm run trivia-api:fetch -- food_and_drink=350 music=250
//   npm run trivia-api:fetch -- film_and_tv=400 film_and_tv:topic:sitcoms=60
//
// Each number is how many we want to have in total, counting those already in
// the file. With a tag, it is how many of that category have the tag.
//
// It uses the free, documented endpoint, which gives random questions, and it
// asks for only a limited number of them, slowly. Questions are from The Trivia
// API (https://the-trivia-api.com), CC BY-NC 4.0, for noncommercial use.
//
// Afterwards every new question needs a rating, see the README.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { TriviaApiFile, TriviaApiQuestion } from '../shared/triviaApi.ts'

const ENDPOINT = 'https://the-trivia-api.com/v2/questions'
const MOST_REQUESTS = 100
const PAUSE_MS = 1000
// Random questions repeat more and more. After this many requests in a row with
// nothing new, a category or tag has given what it has.
const GIVE_UP_AFTER = 3

const file = new URL('../data/the-trivia-api/questions.json', import.meta.url)
const today = new Date().toISOString().slice(0, 10)

const wishes = process.argv.slice(2).map((argument) => {
  const [, category, tag, count] = argument.match(/^([a-z_]+)(?::(.+))?=(\d+)$/) ?? []
  if (!category) {
    console.error(`"${argument}" doesn't look like food_and_drink=350 or film_and_tv:topic:sitcoms=60`)
    process.exit(1)
  }
  return { category, tag, count: Number(count) }
})
if (wishes.length === 0) {
  console.error('Usage: npm run trivia-api:fetch -- food_and_drink=350')
  process.exit(1)
}

const saved: TriviaApiFile = existsSync(file)
  ? JSON.parse(readFileSync(file, 'utf8'))
  : {
      source: 'The Trivia API',
      url: 'https://the-trivia-api.com',
      license: 'CC BY-NC 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
      fetched: [],
      questions: [],
    }
const ids = new Set(saved.questions.map(({ id }) => id))
const before = ids.size
let requests = 0

async function ask(category: string, tag?: string): Promise<TriviaApiQuestion[]> {
  const url = new URL(ENDPOINT)
  url.search = new URLSearchParams({ limit: '50', categories: category, difficulties: 'easy,medium', contentFilter: 'family', ...(tag ? { tags: tag } : {}) }).toString()
  while (requests < MOST_REQUESTS) {
    if (requests++ > 0) await wait(PAUSE_MS)
    const response = await fetch(url, { headers: { 'User-Agent': 'trivia-import/1.0' } })
    if (response.status === 429) {
      await wait(1000 * (Number(response.headers.get('Retry-After')) || 30))
      continue
    }
    if (!response.ok) throw new Error(`The Trivia API answered ${response.status}`)
    return (await response.json()) as TriviaApiQuestion[]
  }
  return []
}

try {
  for (const { category, tag, count } of wishes) {
    const have = () => saved.questions.filter((question) => question.category === category && (!tag || question.tags.includes(tag))).length
    let nothingNew = 0
    while (have() < count && nothingNew < GIVE_UP_AFTER && requests < MOST_REQUESTS) {
      const fresh = (await ask(category, tag)).filter(({ id, type }) => type === 'text_choice' && !ids.has(id)).slice(0, count - have())
      nothingNew = fresh.length === 0 ? nothingNew + 1 : 0
      for (const question of fresh) {
        ids.add(question.id)
        saved.questions.push(question) // exactly as it came
      }
    }
    console.log(`${category}${tag ? ` ${tag}` : ''}: ${have()} of ${count}`)
  }
} finally {
  // Also after an error, keep what we got.
  if (ids.size > before) {
    saved.fetched.push({ date: today, count: ids.size - before })
    const { questions, ...about } = saved
    const lines = questions.map((question) => JSON.stringify(question)).join(',\n')
    writeFileSync(file, `${JSON.stringify(about, null, 1).slice(0, -2)},\n "questions": [\n${lines}\n]}\n`)
  }
  console.log(`${ids.size - before} new questions in ${requests} requests, ${ids.size} in all.`)
}
