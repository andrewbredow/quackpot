// Plays a full game with 12 pretend phones against the running dev server.
//
//   npm run dev        (in one terminal)
//   npm run simulate   (in another; add an address to test a different server)
//
// It keeps its own score to compare with the server's, drops one phone in the
// middle, and checks that no answer reaches a phone before the reveal.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FINAL_ROUND, NORMAL_ROUNDS } from '../shared/config.ts'
import type { ClientMessage, Difficulty, Question, RoomView, ServerMessage } from '../shared/types.ts'

const server = process.argv[2] ?? 'http://localhost:5173'
const PLAYERS = 12
const TINY_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const questions: Question[] = JSON.parse(readFileSync(new URL('../data/questions.json', import.meta.url), 'utf8'))
const findQuestion = (text: string) => questions.filter((question) => question.text === text)

let messagesChecked = 0

class Phone {
  socket!: WebSocket
  room: RoomView | null = null
  photosReceived = new Set<string>()
  expectedScore = 0
  readonly name: string
  readonly token: string

  constructor(number: number) {
    this.name = `Phone ${number}`
    this.token = `simulated-${crypto.randomUUID()}`
  }

  async connect(code: string): Promise<void> {
    this.room = null
    this.socket = new WebSocket(`${server.replace(/^http/, 'ws')}/api/rooms/${code}/socket`)
    this.socket.onmessage = (event) => this.receive(String(event.data))
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve
      this.socket.onerror = () => reject(new Error(`${this.name} could not connect to ${server}`))
    })
    this.send({ type: 'join', token: this.token, name: this.name, photo: this.name === 'Phone 2' ? TINY_PHOTO : null })
    await waitUntil(() => this.room !== null, `${this.name} to join`)
  }

  receive(data: string) {
    const message: ServerMessage = JSON.parse(data)
    if (message.type === 'error') throw new Error(`${this.name} got an error: ${message.message}`)
    if (message.type === 'photo') this.photosReceived.add(message.playerId)
    if (message.type === 'room') {
      checkForLeaks(message.room, data)
      this.room = message.room
    }
  }

  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message))
  }

  get you() {
    return this.room!.players.find((player) => player.id === this.room!.youId)!
  }
}

/** Before the reveal, the answer may only appear as one of the options or in this player's own answer. */
function checkForLeaks(room: RoomView, raw: string) {
  assert(!raw.includes('simulated-'), 'a secret player token was sent out')
  if (room.phase !== 'question') return
  assert.equal(room.correctAnswer, null)
  assert.equal(room.results, null)
  const { text, options, ...rest } = room.question!
  assert.deepEqual(Object.keys(rest).sort(), ['category', 'difficulty', 'isTrueFalse'])

  const withoutAllowed = JSON.stringify({ ...room, question: rest, yourAnswer: null }).toLowerCase()
  for (const question of findQuestion(text)) {
    // Very short answers like "3" also show up in scores and codes.
    if (question.kind === 'choice' && question.answer.length > 3 && !room.question!.category.includes(question.answer)) {
      assert(!withoutAllowed.includes(JSON.stringify(question.answer).toLowerCase()), `the answer to "${text}" leaked`)
    }
    if (options) assert.equal(options.length, question.kind === 'choice' ? 4 : 2)
  }
  messagesChecked++
}

async function waitUntil(isTrue: () => boolean, what: string): Promise<void> {
  const giveUpAt = Date.now() + 15_000
  while (!isTrue()) {
    if (Date.now() > giveUpAt) throw new Error(`Waited too long for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

const everyone = (phones: Phone[], phase: RoomView['phase'], round: number) =>
  waitUntil(() => phones.every((phone) => phone.room?.phase === phase && phone.room.roundNumber === round), `${phase} ${round}`)

function answerQuestion(phone: Phone, isRight: boolean, wager: number | null) {
  const { text, options } = phone.room!.question!
  const matches = findQuestion(text)
  const question = matches.find((candidate) => !options || options.includes(candidate.answer)) ?? matches[0]
  const wrongAnswer = options ? options.find((option) => option !== question.answer)! : 'zzz quack zzz'
  phone.send({ type: 'answer', answer: isRight ? question.answer : wrongAnswer, wager })
}

async function playGame(mode: 'typed' | 'choice') {
  const response = await fetch(`${server}/api/rooms`, { method: 'POST' })
  const { code } = (await response.json()) as { code: string }
  const phones = Array.from({ length: PLAYERS }, (_, index) => new Phone(index + 1))
  const host = phones[0]
  for (const phone of phones) await phone.connect(code)

  await waitUntil(() => phones.every((phone) => phone.room!.players.length === PLAYERS), 'everyone to see everyone')
  assert.equal(new Set(host.room!.players.map((player) => player.duck)).size, PLAYERS, 'every duck is different')
  await waitUntil(() => phones.every((phone) => phone.photosReceived.size === 1), 'the photo to reach everyone')

  host.send({ type: 'settings', settings: { mode, isPublic: true } })
  await waitUntil(() => phones[5].room!.settings.mode === mode, 'the settings')
  await waitForOpenRoom(code)
  host.send({ type: 'start' })

  for (let round = 1; round <= NORMAL_ROUNDS; round++) {
    await everyone(phones, 'question', round)

    if (round === 5) {
      const dropped = phones[7]
      const scoreBefore = dropped.you.score
      dropped.socket.close()
      await waitUntil(() => host.room!.players.some((player) => !player.connected), 'the drop to be noticed')
      await dropped.connect(code)
      assert.equal(dropped.you.score, scoreBefore, 'a returning phone keeps its score')
      assert.equal(dropped.room!.yourWagersLeft.length, NORMAL_ROUNDS - 4, 'and its wagers')
      assert.equal(dropped.room!.phase, 'question')
      console.log(`  round 5: ${dropped.name} dropped out and came back with ${scoreBefore} points`)
    }

    for (const phone of phones) {
      const isRight = Math.random() < 0.55
      const wagers = phone.room!.yourWagersLeft
      const wager = wagers[Math.floor(Math.random() * wagers.length)]
      if (isRight) phone.expectedScore += wager
      answerQuestion(phone, isRight, wager)
    }
    await everyone(phones, 'reveal', round)
    assert(host.room!.correctAnswer)
    checkScores(phones)
    host.send({ type: 'next' })
  }

  await everyone(phones, 'vote', FINAL_ROUND)
  phones.forEach((phone, index) => phone.send({ type: 'vote', difficulty: (['easy', 'hard', 'hard'] as Difficulty[])[index % 3] }))
  await everyone(phones, 'finalWager', FINAL_ROUND)
  assert.equal(host.room!.final!.difficulty, 'hard')
  phones.forEach((phone, index) => phone.send({ type: 'finalWager', wager: [0, 10, 20][index % 3] }))
  await everyone(phones, 'question', FINAL_ROUND)
  phones.forEach((phone, index) => {
    const isRight = index % 2 === 0
    const wager = [0, 10, 20][index % 3]
    phone.expectedScore = Math.max(0, phone.expectedScore + (isRight ? wager : -wager))
    answerQuestion(phone, isRight, null)
  })
  await everyone(phones, 'reveal', FINAL_ROUND)
  checkScores(phones)
  host.send({ type: 'next' })
  await waitUntil(() => phones.every((phone) => phone.room!.phase === 'awards'), 'the awards')

  const { awards, players } = host.room!
  assert(awards.length >= 3 && awards.length <= 4)
  assert(phones.every((phone) => phone.room!.yourAward), 'everyone has an award of their own')
  for (const award of awards) {
    const names = players.filter((player) => award.playerIds.includes(player.id)).map((player) => player.name)
    console.log(`  ${award.title}: ${names.join(', ')} (${award.detail})`)
  }
  for (const phone of phones) phone.send({ type: 'leave' })
}

function checkScores(phones: Phone[]) {
  for (const phone of phones) assert.equal(phone.you.score, phone.expectedScore, `${phone.name}'s score`)
}

async function waitForOpenRoom(code: string) {
  const giveUpAt = Date.now() + 5000
  while (Date.now() < giveUpAt) {
    const rooms = (await (await fetch(`${server}/api/rooms`)).json()) as { code: string; playerCount: number }[]
    if (rooms.some((room) => room.code === code && room.playerCount === PLAYERS)) return
  }
  throw new Error('The room did not show up in the open rooms list')
}

for (const mode of ['typed', 'choice'] as const) {
  console.log(`${PLAYERS} phones, ${mode} answers`)
  const startedAt = Date.now()
  await playGame(mode)
  console.log(`  full game in ${((Date.now() - startedAt) / 1000).toFixed(1)}s, all scores match`)
}
console.log(`No leaks in ${messagesChecked} messages sent before a reveal.`)
process.exit(0)
