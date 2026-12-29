// Plays full games with 12 pretend phones.
//
//   npm run simulate
//
// It starts its own server with its own storage (add an address to use another
// one, like npm run simulate -- http://localhost:5173).
//
// It keeps its own score to compare with the server's, drops one phone in the
// middle, checks that no answer reaches a phone that can still answer, that
// heckles don't say who sent them, and that rooms disappear once nobody is in them.

import assert from 'node:assert/strict'
import { finalWagersFor, MIXED, PING_MS } from '../shared/config.ts'
import { CLOSE } from '../shared/types.ts'
import { needsChoices } from '../shared/questions.ts'
import type { ClientMessage, Difficulty, RoomView, ServerMessage } from '../shared/types.ts'
import { askedQuestions } from './data.ts'
import { getTestServer } from './test-server.ts'

const testServer = await getTestServer(process.argv[2])
const server = testServer.address
const PLAYERS = 12
const TINY_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const questions = askedQuestions()
const findQuestion = (text: string) => questions.filter((question) => question.text === text)

let messagesChecked = 0

class Phone {
  socket!: WebSocket
  room: RoomView | null = null
  duck: number | null = null // chosen in the lobby
  photosReceived = new Set<string>()
  reactions: Extract<ServerMessage, { type: 'reactions' }>[] = []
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
    const socket = this.socket
    const pings = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), PING_MS) // or we'd count as gone
    socket.onclose = () => clearInterval(pings)
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve
      this.socket.onerror = () => reject(new Error(`${this.name} could not connect to ${server}`))
    })
    this.send({ type: 'join', token: this.token, name: this.name, photo: this.name === 'Phone 2' ? TINY_PHOTO : null, duck: this.duck })
    await waitUntil(() => this.room !== null, `${this.name} to join`)
  }

  receive(data: string) {
    if (data === 'pong') return
    const message: ServerMessage = JSON.parse(data)
    if (message.type === 'error') throw new Error(`${this.name} got an error: ${message.message}`)
    if (message.type === 'reactions') {
      assert.deepEqual(Object.keys(message).sort(), ['counts', 'heard', 'type', 'yours'], 'nothing about who heckled')
      this.reactions.push(message)
    }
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

/**
 * Before the reveal: a phone that can still answer gets nobody's answer. One
 * that can't gets them all, but not which is right, nor anyone else's wager.
 */
function checkForLeaks(room: RoomView, raw: string) {
  assert(!raw.includes('simulated-'), 'a secret player token was sent out')
  if (room.hostId !== room.youId) assert.equal(room.helperIds, null, 'only the host knows who has helpers')
  if (!room.yourHelpers) assert.deepEqual([room.yourPeek, room.yourCrumbs, room.peekIds], [null, null, []])
  if (room.phase !== 'question' && room.phase !== 'calculating') return
  assert.deepEqual([room.correctAnswer, room.results, room.yourBadge], [null, null, null])
  assert.deepEqual(Object.keys(room.question!).sort(), ['category', 'difficulty', 'isTrueFalse', 'options', 'text'])
  // Two options have gone for someone who used Breadcrumbs.
  assert.equal(room.question!.options?.length ?? 4, room.question!.isTrueFalse || (room.yourCrumbs && room.question!.options) ? 2 : 4)
  if (room.yourPeek) assert.deepEqual(Object.keys(room.yourPeek).sort(), ['answer', 'line', 'name', 'playerId'])
  for (const player of room.players) {
    assert.deepEqual(Object.keys(player).sort(), ['connected', 'duck', 'hasPhoto', 'id', 'isReady', 'name', 'rank', 'score'])
  }

  const canStillAnswer = room.phase === 'question' && room.yourAnswer === null
  if (canStillAnswer) assert.equal(room.answers, null, 'answers were sent to someone who can still answer')
  else for (const row of room.answers!) assert.deepEqual(Object.keys(row).sort(), ['id', 'playerIds', 'text'])

  // And nowhere else in the message. Very short answers like "3" also show up
  // in scores and codes.
  const { text, options: _, ...rest } = room.question!
  const withoutAllowed = JSON.stringify({ ...room, question: rest, yourAnswer: null, answers: null, yourPeek: null }).toLowerCase()
  const matches = findQuestion(text)
  if (!room.question!.options) assert(matches.some((question) => !needsChoices(question)), `"${text}" can't be typed`)
  for (const question of matches) {
    if (question.kind === 'choice' && question.answer.length > 3 && !rest.category.includes(question.answer)) {
      assert(!withoutAllowed.includes(JSON.stringify(question.answer).toLowerCase()), `the answer to "${text}" leaked`)
    }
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

/** Three phones have answered, the rest are thinking. */
async function heckleEachOther([author, heckler, third, thinking]: Phone[]) {
  const last = (phone: Phone) => phone.reactions.at(-1)
  const id = author.you.id
  for (const phone of [author, heckler, third]) phone.reactions = []
  thinking.reactions = []

  heckler.send({ type: 'react', answerId: id, reaction: 'quack' })
  await waitUntil(() => [author, heckler, third].every((phone) => last(phone)?.counts[id]?.[0] === 1), 'the heckle to arrive')
  assert.equal(last(author)!.heard, 'quack', 'the author hears it')
  assert.deepEqual([last(third)!.heard, last(third)!.yours], [null, {}], 'a third player only sees the count')
  assert.deepEqual(last(heckler)!.yours, { [id]: 'quack' })

  // A thinking phone can't heckle, and nobody can heckle themselves.
  thinking.send({ type: 'react', answerId: id, reaction: 'ha' })
  author.send({ type: 'react', answerId: id, reaction: 'bold' })
  heckler.send({ type: 'react', answerId: id, reaction: 'ha' })
  await waitUntil(() => last(third)?.counts[id]?.[2] === 1, 'the other heckle to arrive')
  assert.deepEqual(last(third)!.counts, { [id]: [0, 0, 1, 0] }, 'the second replaces the first')
  heckler.send({ type: 'react', answerId: id, reaction: null })
  await waitUntil(() => Object.keys(last(third)!.counts).length === 0, 'the heckle to be taken back')
  heckler.send({ type: 'react', answerId: id, reaction: 'bold' })
  await waitUntil(() => last(third)?.counts[id]?.[3] === 1, 'the last heckle')
  assert.equal(thinking.reactions.length, 0, 'someone who can still answer hears nothing')
}

/** In the lobby, over real connections. */
async function changeLooks(phones: Phone[]) {
  const [host, , c, d] = phones
  const lookOf = (viewer: Phone, phone: Phone) => viewer.room!.players.find((player) => player.id === phone.you.id)!
  const everyoneSees = (phone: Phone, isRight: (look: { duck: number; hasPhoto: boolean }) => boolean, what: string) =>
    waitUntil(() => phones.every((viewer) => isRight(lookOf(viewer, phone))), what)

  // Two pick the same duck at once: both get one, and not the same.
  const taken = host.room!.players.map((player) => player.duck)
  const wanted = taken.includes(50) ? 60 : 50
  c.send({ type: 'look', duck: wanted })
  d.send({ type: 'look', duck: wanted })
  await everyoneSees(c, ({ duck }) => duck >= wanted && duck < wanted + PLAYERS, 'the first new duck')
  await everyoneSees(d, ({ duck }) => duck >= wanted && duck < wanted + PLAYERS, 'the second new duck')
  assert.equal(new Set(host.room!.players.map((player) => player.duck)).size, PLAYERS, 'every duck still is different')

  // A photo, and back to the duck. A latecomer must not get the old photo.
  for (const phone of phones) phone.photosReceived.clear()
  c.send({ type: 'look', duck: c.you.duck, photo: TINY_PHOTO })
  await everyoneSees(c, ({ hasPhoto }) => hasPhoto, 'the photo')
  assert(phones.every((phone) => phone.photosReceived.has(c.you.id)), 'everyone got the photo')
  c.send({ type: 'look', duck: c.you.duck, photo: null })
  await everyoneSees(c, ({ hasPhoto }) => !hasPhoto, 'the duck again')
  d.photosReceived.clear()
  d.duck = d.you.duck
  d.socket.close()
  await d.connect(host.room!.code)
  assert.equal(d.you.duck, d.duck, 'a returning phone keeps the duck it chose')
  assert(!d.photosReceived.has(c.you.id), 'a removed photo is gone')
}

/** The fourth phone has helpers, and is the only one of these four still thinking. */
async function useHelpers(phones: Phone[]) {
  const [author, second, third, helped] = phones
  const answers = [author, second, third].map((phone) => phone.room!.yourAnswer!)
  await waitUntil(() => helped.room!.peekIds.length === 3, 'three answers to look at')
  assert.equal(helped.room!.answers, null)
  second.send({ type: 'peek', playerId: author.you.id }) // has no helpers
  helped.send({ type: 'peek', playerId: phones[5].you.id }) // hasn't answered
  helped.send({ type: 'peek', playerId: author.you.id })
  await waitUntil(() => helped.room!.yourPeek !== null && author.room!.copiedLines.length === 1, 'the peek')
  assert.equal(helped.room!.yourPeek!.answer, answers[0])
  helped.send({ type: 'peek', playerId: second.you.id }) // only once
  helped.send({ type: 'crumbs' })
  const { isTrueFalse, options } = helped.room!.question!
  if (!isTrueFalse) {
    await waitUntil(() => helped.room!.yourCrumbs !== null, 'the crumbs')
    if (options) assert.equal(helped.room!.question!.options!.length, 2)
    else assert(helped.room!.yourCrumbs!.hint)
  }
  assert.equal(helped.room!.yourPeek!.playerId, author.you.id)
  for (const phone of phones) {
    if (phone !== author) assert.deepEqual(phone.room!.copiedLines, [], 'only the one who was copied is told')
    if (phone !== helped) assert.equal(phone.room!.yourPeek, null)
  }
}

async function playGame(mode: 'typed' | 'choice', rounds: number, category: string) {
  const finalRound = rounds + 1
  const response = await fetch(`${server}/api/rooms`, { method: 'POST' })
  const { code } = (await response.json()) as { code: string }
  const phones = Array.from({ length: PLAYERS }, (_, index) => new Phone(index + 1))
  const host = phones[0]
  for (const phone of phones) await phone.connect(code)

  await waitUntil(() => phones.every((phone) => phone.room!.players.length === PLAYERS), 'everyone to see everyone')
  assert.equal(new Set(host.room!.players.map((player) => player.duck)).size, PLAYERS, 'every duck is different')
  await waitUntil(() => phones.every((phone) => phone.photosReceived.size === 1), 'the photo to reach everyone')

  await changeLooks(phones)

  host.send({ type: 'settings', settings: { category } })
  host.send({ type: 'settings', settings: { mode, rounds } })
  await waitUntil(() => phones[5].room!.settings.mode === mode && phones[5].room!.settings.rounds === rounds, 'the settings')
  await waitForOpenRoom(code)
  host.send({ type: 'helpers', playerId: phones[3].you.id, isOn: true })
  await waitUntil(() => phones[3].room!.yourHelpers?.length === 2 * (rounds / 5) && host.room!.helperIds!.length === 1, 'the helpers')
  host.send({ type: 'start' })
  // Just too late: refused without a word. An error would stop this test.
  const looks = JSON.stringify(host.room!.players.map(({ duck, hasPhoto }) => [duck, hasPhoto]))
  await waitUntil(() => host.room!.phase === 'question', 'the start')
  phones[4].send({ type: 'look', duck: 99, photo: TINY_PHOTO })

  for (let round = 1; round <= rounds; round++) {
    await everyone(phones, 'question', round)
    if (category !== MIXED) assert.equal(host.room!.question!.category, category)

    if (round === 5) {
      const dropped = phones[7]
      const scoreBefore = dropped.you.score
      dropped.socket.close()
      await waitUntil(() => host.room!.players.some((player) => !player.connected), 'the drop to be noticed')
      await dropped.connect(code)
      assert.equal(dropped.you.score, scoreBefore, 'a returning phone keeps its score')
      assert.equal(dropped.room!.yourWagersLeft.length, rounds - 4, 'and its wagers')
      assert.equal(dropped.room!.phase, 'question')
      console.log(`  round 5: ${dropped.name} dropped out and came back with ${scoreBefore} points`)
    }

    for (const [index, phone] of phones.entries()) {
      const isRight = index === 0 ? true : index < 3 ? false : Math.random() < 0.55
      const wagers = phone.room!.yourWagersLeft
      const wager = wagers[Math.floor(Math.random() * wagers.length)]
      if (isRight) phone.expectedScore += wager
      answerQuestion(phone, isRight, wager)
      if (index === 2 && round <= 2) {
        await waitUntil(() => phones.slice(0, 3).every((phone) => phone.room!.answers?.length === 2), 'three answers')
        await heckleEachOther([phones[0], phones[1], phones[2], phones[3]])
        if (round === 2) await useHelpers(phones)
      }
      if (index === 3 && round === 1) {
        await waitUntil(() => phone.reactions.length > 0, 'the earlier heckles')
        assert.deepEqual(phone.reactions[0], { type: 'reactions', counts: { [phones[0].you.id]: [0, 0, 0, 1] }, yours: {}, heard: null })
      }
    }
    await everyone(phones, 'reveal', round)
    if (round === 1) assert.equal(JSON.stringify(host.room!.players.map(({ duck, hasPhoto }) => [duck, hasPhoto])), looks, 'nobody changes during a game')
    assert(host.room!.correctAnswer)
    checkScores(phones)
    host.send({ type: 'next' })
  }

  await everyone(phones, 'vote', finalRound)
  phones.forEach((phone, index) => phone.send({ type: 'vote', difficulty: (['easy', 'hard', 'hard'] as Difficulty[])[index % 3] }))
  await everyone(phones, 'finalWager', finalRound)
  assert.equal(host.room!.final!.difficulty, 'hard')
  phones.forEach((phone, index) => phone.send({ type: 'finalWager', wager: finalWagersFor(rounds)[index % 3] }))
  await everyone(phones, 'question', finalRound)
  phones.forEach((phone, index) => {
    const isRight = index % 2 === 0
    const wager = finalWagersFor(rounds)[index % 3]
    phone.expectedScore = Math.max(0, phone.expectedScore + (isRight ? wager : -wager))
    answerQuestion(phone, isRight, null)
  })
  await everyone(phones, 'reveal', finalRound)
  checkScores(phones)
  host.send({ type: 'next' })
  await waitUntil(() => phones.every((phone) => phone.room!.phase === 'awards'), 'the awards')

  const { awards, players } = host.room!
  const bigAwards = awards.filter((award) => award.id !== 'insideJob') // that one is an extra
  assert.equal(phones[3].room!.yourHelpers!.length, 2 * (rounds / 5), 'new helpers for the next game')
  assert(bigAwards.length >= 3 && bigAwards.length <= 4)
  assert(phones.every((phone) => phone.room!.yourAward), 'everyone has an award of their own')
  for (const award of awards) {
    const names = players.filter((player) => award.playerIds.includes(player.id)).map((player) => player.name)
    console.log(`  ${award.title}: ${names.join(', ')} (${award.detail})`)
  }

  // The room closes with the last one out.
  for (const phone of phones) phone.send({ type: 'leave' })
  await waitUntil(() => phones.every((phone) => phone.socket.readyState === WebSocket.CLOSED), 'everyone to be out')
  assert(!(await openRooms()).some((room) => room.code === code), 'an empty room is no longer listed')
  assert.equal(await closeCodeFor(code), CLOSE.noRoom, 'and no longer exists')
}

type ListedRoom = { code: string; playerCount: number }

async function openRooms(): Promise<ListedRoom[]> {
  return (await fetch(`${server}/api/rooms`)).json() as Promise<ListedRoom[]>
}

function closeCodeFor(code: string): Promise<number> {
  const socket = new WebSocket(`${server.replace(/^http/, 'ws')}/api/rooms/${code}/socket`)
  socket.onopen = () => socket.send(JSON.stringify({ type: 'join', token: 'simulated-0000000000', name: 'Nobody', photo: null }))
  return new Promise((resolve) => (socket.onclose = (event) => resolve(event.code)))
}

/** A server crash cuts everyone off without a goodbye. Nobody returns, so the room must go. */
async function crashWithRoomOpen() {
  const { code } = (await (await fetch(`${server}/api/rooms`, { method: 'POST' })).json()) as { code: string }
  const phones = [new Phone(1), new Phone(2), new Phone(3)]
  for (const phone of phones) await phone.connect(code)
  assert((await openRooms()).some((room) => room.code === code), 'the room is listed')

  await testServer.restart()
  const startedAt = Date.now()
  while ((await openRooms()).some((room) => room.code === code)) {
    assert(Date.now() - startedAt < 150_000, 'an abandoned room is still listed after 2.5 minutes')
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  console.log(`  gone from the list ${Math.round((Date.now() - startedAt) / 1000)}s after the restart`)

  // Within half an hour a phone may still come back, with its score.
  await phones[0].connect(code)
  assert(!phones[0].room!.players.find((player) => player.name === 'Phone 2')!.connected, 'the others show as away')
}

function checkScores(phones: Phone[]) {
  for (const phone of phones) assert.equal(phone.you.score, phone.expectedScore, `${phone.name}'s score`)
}

async function waitForOpenRoom(code: string) {
  const giveUpAt = Date.now() + 5000
  while (Date.now() < giveUpAt) {
    if ((await openRooms()).some((room) => room.code === code && room.playerCount === PLAYERS)) return
  }
  throw new Error('The room did not show up in the open rooms list')
}

for (const [mode, rounds, category] of [['typed', 10, MIXED], ['choice', 5, MIXED], ['typed', 15, 'Food & Drink'], ['choice', 10, 'Movies, TV & Celebrities']] as const) {
  console.log(`${PLAYERS} phones, ${mode} answers, ${rounds} questions, ${category}`)
  const startedAt = Date.now()
  await playGame(mode, rounds, category)
  console.log(`  full game in ${((Date.now() - startedAt) / 1000).toFixed(1)}s, all scores match`)
}
console.log(`No leaks in ${messagesChecked} messages sent before a reveal.`)
if (!process.argv[2]) {
  console.log('Server crash with a room open')
  await crashWithRoomOpen()
}
testServer.stop()
process.exit(0)
