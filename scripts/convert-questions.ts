// Turns an Open Trivia DB export into data/questions.json.
//
//   npm run questions -- path/to/opentdb.json
//
// The export we use is opentdb.json from github.com/kickturn/opentdb-scraper.
// Questions are from Open Trivia DB (https://opentdb.com), CC BY-SA 4.0.

import { readFileSync, writeFileSync } from 'node:fs'
import type { Question } from '../shared/types.ts'
import { markPeople } from './find-people.ts'

type ExportedQuestion = {
  type: 'multiple' | 'boolean'
  difficulty: 'easy' | 'medium' | 'hard'
  category: string
  question: string
  correct_answer: string
  incorrect_answers: string[]
}

// Every named HTML entity that appears in the export.
const NAMED_ENTITIES: Record<string, string> = {
  quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…',
  shy: '', lrm: '', rlm: '', // invisible formatting characters: drop them
  prime: '′', Prime: '″', deg: '°', minus: '−', divide: '÷', times: '×', sup2: '²', sup3: '³',
  micro: 'µ', reg: '®', trade: '™', copy: '©', iquest: '¿', iexcl: '¡', pound: '£', euro: '€',
  aacute: 'á', Aacute: 'Á', agrave: 'à', acirc: 'â', atilde: 'ã', auml: 'ä', Auml: 'Ä', aring: 'å', Aring: 'Å',
  aelig: 'æ', AElig: 'Æ', ccedil: 'ç', Ccedil: 'Ç', eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È',
  ecirc: 'ê', euml: 'ë', iacute: 'í', Iacute: 'Í', icirc: 'î', iuml: 'ï', eth: 'ð', ntilde: 'ñ', Ntilde: 'Ñ',
  oacute: 'ó', Oacute: 'Ó', ograve: 'ò', ocirc: 'ô', otilde: 'õ', ouml: 'ö', Ouml: 'Ö', oslash: 'ø', Oslash: 'Ø',
  scaron: 'š', Scaron: 'Š', szlig: 'ß', uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü', Uuml: 'Ü',
  yacute: 'ý', yuml: 'ÿ',
  Delta: 'Δ', Nu: 'Ν', Omicron: 'Ο', Phi: 'Φ', Pi: 'Π', Psi: 'Ψ', Sigma: 'Σ', Tau: 'Τ', Omega: 'Ω',
  alpha: 'α', beta: 'β', gamma: 'γ', pi: 'π', omega: 'ω',
}

function decode(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (entity, name: string) => {
      if (/^#x/i.test(name)) return String.fromCodePoint(parseInt(name.slice(2), 16))
      if (name.startsWith('#')) return String.fromCodePoint(parseInt(name.slice(1), 10))
      const character = NAMED_ENTITIES[name]
      if (character === undefined) throw new Error(`Unknown entity ${entity} in: ${text}`)
      return character
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function convert(exported: ExportedQuestion): Question {
  return {
    kind: exported.type === 'boolean' ? 'truefalse' : 'choice',
    difficulty: exported.difficulty,
    category: decode(exported.category).replace(/^(Entertainment|Science): /, ''),
    text: decode(exported.question),
    answer: decode(exported.correct_answer),
    wrong: exported.incorrect_answers.map(decode),
  }
}

const source = process.argv[2]
if (!source) {
  console.error('Usage: npm run questions -- path/to/opentdb.json')
  process.exit(1)
}

const exported: ExportedQuestion[] = JSON.parse(readFileSync(source, 'utf8')).results
const seen = new Set<string>()
const unique = exported.map(convert).filter((question) => {
  // The same wording can be a different question ("Which of these is a fruit?"),
  // so a duplicate must match on its answer too.
  const key = `${question.text}|${question.answer}`.toLowerCase()
  if (seen.has(key)) return false
  seen.add(key)
  return true
})
const questions = markPeople(unique)

// One question per line keeps the file small but still readable in a diff.
const lines = questions.map((question) => JSON.stringify(question)).join(',\n')
writeFileSync(new URL('../data/questions.json', import.meta.url), `[\n${lines}\n]\n`)

const categories = new Set(questions.map((question) => question.category))
console.log(`Wrote ${questions.length} questions in ${categories.size} categories (${exported.length - questions.length} duplicates dropped).`)
console.log(`${questions.filter((question) => question.person).length} answers are people, so their last name is enough.`)
