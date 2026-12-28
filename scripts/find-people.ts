// Marks the questions whose answer is a person, because then a last name is
// enough: "Lincoln" for "Abraham Lincoln". Open Trivia DB doesn't say what
// kind of thing an answer is, so this looks for clues. When in doubt it says
// no: the host can still approve an answer, and "United" for "Manchester
// United" should not count by itself.

import { lastNamesOf } from '../shared/lastNames.ts'
import { normalize } from '../shared/matching.ts'
import type { Question } from '../shared/types.ts'

// Capitalized words, with an optional particle: "Ludwig van Beethoven".
const NAME_WORD = "\\p{Lu}[\\p{L}.'’-]*"
const LOOKS_LIKE_A_NAME = new RegExp(`^${NAME_WORD}( (${NAME_WORD}|van|von|der|den|de|da|di|du|del|la|le|bin|al))* ${NAME_WORD}$`, 'u')
const NOT_A_NAME = /^(The|A|An|My|In|On|Team) |['’]s |^(\p{Lu}\.?)+ \p{Lu}{2,}$/u

const JOBS =
  'actor|actress|singer|songwriter|singer-songwriter|musician|rapper|composer|author|writer|novelist|poet|playwright|artist|painter|' +
  'sculptor|architect|director|filmmaker|producer|president|prime minister|politician|dictator|scientist|physicist|' +
  'chemist|mathematician|astronomer|philosopher|inventor|engineer|astronaut|cosmonaut|explorer|general|player|footballer|driver|' +
  'boxer|wrestler|athlete|golfer|comedian|presenter|person|man|woman|guitarist|drummer|bassist|vocalist|pianist|' +
  'character|protagonist|antagonist|villain|detective|criminal|serial killer|psychologist|psychiatrist|economist|designer|' +
  'celebrity|traitor|biologist|naturalist|activist|DJ'
const ASKS_WHO = /\b(who|whom|whose)\b/i
const ASKS_WHICH_PERSON = new RegExp(`\\b(which|what)( (?!of |is |was |are |did |does |do )[\\w'’.-]+){0,5}? (${JOBS})\\b(?! (song|album|movie|film|game|band|class|type|series))`, 'i')
const ASKS_FOR_A_NAME = new RegExp(
  `\\b(real|birth) name of|['’]s (real|birth) name|\\bname of the ([\\w'’-]+ ){0,4}(${JOBS})\\b|\\b(${JOBS})['’]s name|\\balter[- ]ego of|\\bwhich is the (${JOBS})\\b`,
  'i',
)
// "Doctor Who" and "The Who" are not questions.
const WHO_TITLES = /\b(doctor|dr\.?|the) who\b/gi
// Here the last name alone would be too little.
const ASKS_FOR_FULL_NAME = /\b(full|first|middle|maiden) name/i
// The answer can be a club or a company just as well as a person.
const COULD_BE_A_GROUP = /\bwho (won|published|owns|are)\b|\bcompany\b/i

// Where the clues above get it wrong; found by reading the whole list. Do the
// same after changing the clues or the questions.
const NOT_PEOPLE = ['New Zealand', 'Accounting Fraud', 'Major Fraud', 'Pet Shop Boys', 'Santa Clara Vanguard', 'Big Daddy', 'Strong Bad', 'Lynyrd Skynyrd']
const ALSO_PEOPLE = [
  'Andrew Scott Reisse', 'Antoine de Saint-Exupéry', 'Barack Obama', 'Bear McCreary', 'Benjamin Franklin', 'Charlie Chaplin',
  'Charlie Sheen', 'Chloe Price', 'Dale Earnhardt', 'Damian Wayne', 'Dan Marino', 'Dave Grohl', 'Dave Mustaine', 'Dennis Ritchie',
  'Dick Grayson', 'DING Ning (China)', 'Don Cherry', 'Elton John', 'Eric Idle', 'Erwin Rommel', 'Frank Bruno', 'George Eliot',
  'George Orwell', 'George W. Bush', 'Geri Halliwell', 'Gordon Freeman', 'Gordon Ramsay', 'Helen Wood', 'Howard Stern',
  'Isaac Kleiner', 'Jack Black', 'Jackie Robinson', 'James Dougherty', 'Jim Stark', 'Joe DiMaggio', 'John Lennon', 'John McVie',
  'Joseph Clarence', 'Kanye West', 'Karen Smith', 'Karl Ruprecht Kroenen', 'Keegan-Michael Key', 'Kyoko Ito', 'Lonnie Johnson',
  'Louis Theroux', 'Ma Long (China)', 'Makoto Kino', 'Martin Sheen', 'Max Goose', 'Miranda Wright', 'Paul McCartney',
  'Pendleton Ward', 'Peter Fleming', 'Rebecca Sugar', 'Richard Bachman', 'Richard Branson', 'Richard Neville', 'Ringo Starr',
  'Robbie Williams', 'Roy Harper', 'Sir Alex Ferguson', 'Stefan Burnett', 'Theresa May', 'Tom Vasel', 'Wally West',
]

export function markPeople(questions: Question[]): Question[] {
  // Words that turn up in lower case are ordinary words, like "united".
  const ordinaryWords = new Set(questions.flatMap((question) => question.text.match(/(?<![\p{L}'’])\p{Ll}{2,}/gu) ?? []))
  const isOrdinary = (word: string) => ordinaryWords.has(word.toLowerCase())

  const asksForPerson = (question: Question) => {
    const text = question.text.replace(WHO_TITLES, '')
    if (question.kind === 'truefalse' || ASKS_FOR_FULL_NAME.test(text)) return false
    return ASKS_WHO.test(text) || ASKS_WHICH_PERSON.test(text) || ASKS_FOR_A_NAME.test(text)
  }
  const looksLikeName = (text: string) => LOOKS_LIKE_A_NAME.test(text) && !NOT_A_NAME.test(text)

  // Learn first names from the clear cases. They vouch for people whose last
  // name is an ordinary word, like Theresa May or Jack Black.
  const firstNames = new Set<string>()
  for (const question of questions) {
    if (!asksForPerson(question) || COULD_BE_A_GROUP.test(question.text)) continue
    for (const name of [question.answer, ...question.wrong].filter(looksLikeName)) {
      const [first] = name.split(' ')
      const last = lastNamesOf(name).at(-1)
      if (last && !isOrdinary(last) && !isOrdinary(first)) firstNames.add(first)
    }
  }

  const isPerson = ({ answer, text }: Question, asksWho: boolean) => {
    const lastName = lastNamesOf(answer).at(-1)
    if (!lastName || NOT_PEOPLE.includes(answer) || ASKS_FOR_FULL_NAME.test(text)) return false
    // Don't accept what the question already gives away: "Who is Luke
    // Skywalker's father?"
    if (` ${normalize(text)} `.includes(` ${normalize(lastName)} `) || normalize(text).includes(`${normalize(lastName)}s `)) return false
    if (ALSO_PEOPLE.includes(answer)) return true

    const needsKnownFirstName = isOrdinary(lastName) || COULD_BE_A_GROUP.test(text)
    return asksWho && looksLikeName(answer) && (!needsKnownFirstName || firstNames.has(answer.split(' ')[0]))
  }

  return questions.map((question) => (isPerson(question, asksForPerson(question)) ? { ...question, person: true } : question))
}
