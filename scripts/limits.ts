// Checks the safety limits in shared/config.ts over real connections: a full
// party must not notice them, and a prankster must.
//
//   npm run limits
//
// It always starts its own server, so it can't bother a real game. The limits
// that take an hour are only in the unit tests.

import assert from 'node:assert/strict'
import { MAX_CONNECTIONS, MAX_NEW_ROOMS, MAX_OPEN_ROOMS, MAX_PHOTO_LENGTH, MAX_PLAYERS, MOST_IGNORED_MESSAGES, MOST_OVERSIZED_MESSAGES, PING_MS } from '../shared/config.ts'
import { REACTIONS } from '../shared/reactions.ts'
import { CLOSE, type ClientMessage, type RoomView, type ServerMessage } from '../shared/types.ts'
import { askedQuestions } from './data.ts'
import { getTestServer } from './test-server.ts'

const ROUNDS = 5
const HECKLE_EVERY_MS = 100
const testServer = await getTestServer()
const server = testServer.address
const questions = askedQuestions()

class Phone {
  socket: WebSocket | null = null
  room: RoomView | null = null
  expectedScore = 0
  hecklesSent = 0
  hecklesSeen = 0
  messages = 0
  closeCode: number | null = null
  private pings: NodeJS.Timeout | undefined
  readonly name: string
  readonly token = `limits-${crypto.randomUUID()}`

  constructor(number: number) {
    this.name = `Phone ${number}`
  }

  /** Without joining. */
  async connect(code: string): Promise<void> {
    const socket = new WebSocket(`${server.replace(/^http/, 'ws')}/api/rooms/${code}/socket`)
    socket.onmessage = (event) => {
      if (this.socket !== socket || event.data === 'pong') return
      this.messages++
      const message: ServerMessage = JSON.parse(String(event.data))
      if (message.type === 'error') throw new Error(`${this.name} got an error: ${message.message}`)
      if (message.type === 'reactions') this.hecklesSeen++
      if (message.type === 'room') this.room = message.room
    }
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = () => reject(new Error(`${this.name} was refused`))
    })
    this.socket = socket
    this.closeCode = null
    clearInterval(this.pings)
    this.pings = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), PING_MS)
    socket.onclose = (event) => {
      if (this.socket === socket) this.closeCode = event.code
    }
  }

  async join(code: string): Promise<void> {
    await this.connect(code)
    this.room = null
    this.send({ type: 'join', token: this.token, name: this.name, photo: null })
    await waitUntil(() => this.room !== null, `${this.name} to join`)
  }

  /** Like the app: if it's refused, try again a little later. Returns how often it was. */
  async rejoin(code: string): Promise<number> {
    for (let refused = 0; ; refused++) {
      try {
        await this.join(code)
        return refused
      } catch (error) {
        if (refused === 10) throw error
        await sleep(Math.min(500 * (refused + 1), 4000))
      }
    }
  }

  /** The signal is gone: no goodbye, and the server still thinks the old connection is fine. */
  loseSignal() {
    clearInterval(this.pings)
    this.socket = null
  }

  send(message: ClientMessage | { type: 'junk' }) {
    this.socket!.send(JSON.stringify(message))
  }

  get you() {
    return this.room!.players.find((player) => player.id === this.room!.youId)!
  }

  answer(isRight: boolean) {
    const { text, options } = this.room!.question!
    const question = questions.find((candidate) => candidate.text === text && options!.includes(candidate.answer))!
    const wager = this.room!.isFinal ? null : this.room!.yourWagersLeft.at(-1)!
    if (isRight) this.expectedScore += wager ?? this.room!.yourWager!
    else if (wager === null) this.expectedScore -= this.room!.yourWager!
    this.expectedScore = Math.max(0, this.expectedScore)
    this.send({ type: 'answer', answer: isRight ? question.answer : options!.find((option) => option !== question.answer)!, wager })
  }

  /** Someone hammering the heckle buttons. */
  heckle() {
    const target = this.room?.answers?.find((row) => !row.playerIds.includes(this.room!.youId))
    if (!target || this.socket?.readyState !== WebSocket.OPEN) return
    this.send({ type: 'react', answerId: target.id, reaction: REACTIONS[this.hecklesSent % REACTIONS.length].id })
    this.hecklesSent++
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitUntil(isTrue: () => boolean, what: string): Promise<void> {
  const giveUpAt = Date.now() + 40_000
  while (!isTrue()) {
    if (Date.now() > giveUpAt) throw new Error(`Waited too long for ${what}`)
    await sleep(10)
  }
}

/** Pretends to come from another home. Cloudflare fills this in for real, and doesn't let anyone else. */
async function newRoom(address: string): Promise<{ status: number; code?: string; message?: string }> {
  const response = await fetch(`${server}/api/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': address } })
  return { status: response.status, ...((await response.json()) as object) }
}

async function leaveAll(phones: Phone[]) {
  for (const phone of phones) phone.send({ type: 'leave' })
  await waitUntil(() => phones.every((phone) => phone.closeCode === CLOSE.left), 'everyone to leave')
}

async function fullParty() {
  const { code } = await newRoom('203.0.113.1')
  const phones = Array.from({ length: MAX_PLAYERS }, (_, index) => new Phone(index + 1))
  const [host] = phones
  await host.join(code!)
  await Promise.all(phones.slice(1).map((phone) => phone.join(code!)))
  await waitUntil(() => phones.every((phone) => phone.room!.players.length === MAX_PLAYERS), 'everyone to be in')
  console.log(`  ${MAX_PLAYERS} phones from one address joined at once`)

  host.send({ type: 'settings', settings: { mode: 'choice', rounds: ROUNDS } })
  host.send({ type: 'settings', settings: { answerSeconds: 90, difficulty: 'mixed', heckles: true } })
  await waitUntil(() => host.room!.settings.answerSeconds === 90, 'the settings')
  host.send({ type: 'start' })

  const hecklers = setInterval(() => phones.forEach((phone) => phone.heckle()), HECKLE_EVERY_MS)
  const everyoneAt = (phase: RoomView['phase'], round: number) =>
    waitUntil(() => phones.every((phone) => phone.room?.phase === phase && phone.room.roundNumber === round), `${phase} ${round}`)

  for (let round = 1; round <= ROUNDS; round++) {
    await everyoneAt('question', round)
    const early = phones.slice(0, MAX_PLAYERS / 2)
    const late = phones.slice(MAX_PLAYERS / 2)
    early.forEach((phone, index) => phone.answer(index % 3 !== 0))
    await waitUntil(() => early.every((phone) => phone.room!.yourAnswer !== null), 'the early answers')

    if (round === 1) await sleep(20_000) // twenty seconds of heckling by ten phones
    if (round === 2) {
      for (const phone of phones) phone.loseSignal()
      const refused = await Promise.all(phones.map((phone) => phone.rejoin(code!)))
      const total = refused.reduce((sum, count) => sum + count, 0)
      console.log(`  round 2: everyone lost their signal and came back at once (${total} tries refused)`)
      assert.equal(total, 0, `${MAX_CONNECTIONS} connections is too few when a whole party reconnects`)
    }
    if (round === 3) {
      for (const phone of phones.slice(5, 15)) phone.socket!.close()
      await waitUntil(() => host.room!.players.filter((player) => !player.connected).length === 10, 'ten to be gone')
      await Promise.all(phones.slice(5, 15).map((phone) => phone.rejoin(code!)))
      console.log('  round 3: ten phones dropped and came back')
    }
    if (round === 4) {
      const answers = early.map((phone) => phone.room!.yourAnswer)
      await testServer.restart()
      await Promise.all(phones.map((phone) => phone.rejoin(code!)))
      assert.equal(host.room!.phase, 'question')
      assert.deepEqual(early.map((phone) => phone.room!.yourAnswer), answers, 'the answers are still there')
      console.log('  round 4: the server restarted in the middle of the question')
    }
    late.forEach((phone, index) => phone.answer(index % 2 === 0))
    await everyoneAt('reveal', round)
    for (const phone of phones) assert.equal(phone.you.score, phone.expectedScore, `${phone.name}'s score`)
    host.send({ type: 'next' })
  }
  await everyoneAt('vote', ROUNDS + 1)
  for (const phone of phones) phone.send({ type: 'vote', difficulty: 'easy' })
  await everyoneAt('finalWager', ROUNDS + 1)
  for (const phone of phones) phone.send({ type: 'finalWager', wager: 5 })
  await everyoneAt('question', ROUNDS + 1)
  phones.forEach((phone, index) => phone.answer(index % 2 === 0))
  await everyoneAt('reveal', ROUNDS + 1)
  for (const phone of phones) assert.equal(phone.you.score, phone.expectedScore, `${phone.name}'s final score`)
  clearInterval(hecklers)
  assert(phones.every((phone) => phone.closeCode === null), 'nobody was hung up on')
  const total = (key: 'hecklesSent' | 'hecklesSeen') => phones.reduce((sum, phone) => sum + phone[key], 0)
  console.log(`  no answer or bet was lost; ${total('hecklesSent')} heckles sent, ${total('hecklesSeen')} updates received`)
  await leaveAll(phones)
}

async function pranksters() {
  const { code } = await newRoom('203.0.113.2')
  const [host, joined, stranger] = [new Phone(1), new Phone(2), new Phone(3)]

  // Before anyone has joined, junk must not close the new room.
  await stranger.connect(code!)
  for (let index = 0; index < 5; index++) stranger.send({ type: 'junk' })
  await host.join(code!)
  await joined.join(code!)
  await sleep(500)

  const before = host.messages
  stranger.send({ type: 'join', token: 'short', name: 'x', photo: null })
  for (let index = 0; index < 200; index++) stranger.send({ type: 'start' })
  await waitUntil(() => stranger.closeCode === CLOSE.tooMuch, 'the stranger to be hung up on')
  assert.equal(stranger.messages, 0)
  assert.equal(host.messages, before, 'nobody heard of it')
  console.log('  junk before joining: nobody hears of it, and hung up on')

  for (let index = 0; index < MOST_IGNORED_MESSAGES + 100; index++) joined.send({ type: 'junk' })
  await waitUntil(() => joined.closeCode === CLOSE.tooMuch, 'the flood to be hung up on')
  console.log(`  a flood after joining: hung up on, others got ${host.messages - before} updates`)
  assert(host.messages - before < 40)

  await joined.join(code!)
  for (let index = 0; index < MOST_OVERSIZED_MESSAGES; index++) joined.socket!.send('x'.repeat(MAX_PHOTO_LENGTH + 2000))
  await waitUntil(() => joined.closeCode === CLOSE.tooMuch, 'the big messages to be hung up on')
  console.log('  messages that are too big: hung up on')

  const crowd = Array.from({ length: MAX_CONNECTIONS - 1 }, (_, index) => new Phone(100 + index))
  for (const phone of crowd) await phone.connect(code!)
  await assert.rejects(new Phone(999).connect(code!), /refused/)
  crowd[0].socket!.close()
  await sleep(300)
  await joined.join(code!)
  console.log(`  connection ${MAX_CONNECTIONS + 1} is refused, and gets in once there is space`)
  for (const phone of crowd) phone.socket!.close()
  await leaveAll([host, joined])
}

async function tooManyRooms() {
  const rooms: string[] = []
  for (let index = 0; index < MAX_OPEN_ROOMS; index++) rooms.push((await newRoom(`198.51.100.${index}`)).code!)
  const refused = await newRoom('198.51.100.99')
  assert.equal(refused.status, 429)
  console.log(`  room ${MAX_OPEN_ROOMS + 1}: "${refused.message}"`)

  const [host, guest] = [new Phone(1), new Phone(2)]
  await host.join(rooms[0])
  await guest.join(rooms[0])
  guest.socket!.close()
  await guest.join(rooms[0])
  console.log('  joining and rejoining still work')
  await leaveAll([host, guest])
  assert.equal((await newRoom('198.51.100.99')).status, 200, 'a room that closes makes space')

  // From one address, opening and closing them one by one.
  const others = [new Phone(3)]
  for (const code of rooms.slice(1)) {
    await others[0].join(code)
    await leaveAll(others)
  }
  for (let index = 0; index < MAX_NEW_ROOMS; index++) {
    const { code } = await newRoom('192.0.2.1')
    await others[0].join(code!)
    await leaveAll(others)
  }
  const tooMany = await newRoom('192.0.2.1')
  assert.equal(tooMany.status, 429)
  assert.equal((await newRoom('192.0.2.2')).status, 200, 'another address still can')
  console.log(`  the next one from the same address: "${tooMany.message}"`)
}

for (const [name, check] of Object.entries({ 'A full party': fullParty, Pranksters: pranksters, 'Too many rooms': tooManyRooms })) {
  console.log(name)
  await check()
}
testServer.stop()
process.exit(0)
