// One game room. Cloudflare runs one of these objects per room code, and all
// phones in the room are connected to it by WebSocket.
//
// The object can be put to sleep at any moment to save money ("hibernation").
// The sockets stay open meanwhile, but variables are lost. So:
//   - the room is saved to storage after every change, and read back on wake-up
//   - timers are alarms, because an alarm wakes the object and setTimeout doesn't
//   - who is on a socket is stored on the socket itself (its "attachment")

import { DurableObject } from 'cloudflare:workers'
import {
  EMPTY_ROOM_MS, IDLE_ROOM_MS, LIST_REFRESH_MS, MAX_CONNECTIONS, MAX_PHOTO_LENGTH, MOST_OVERSIZED_MESSAGES, STALE_MS, UNJOINED_MS,
} from '../shared/config.ts'
import { answersToHeckle, mayHeckle } from '../shared/answers.ts'
import { BUILD } from '../shared/build.ts'
import * as game from '../shared/game.ts'
import type { GameId } from '../shared/games.ts'
import { judgeMessage, type Allowance } from '../shared/messageLimit.ts'
import { countReactions, isReaction, tap, type Reaction, type Taps } from '../shared/reactions.ts'
import { CLOSE } from '../shared/types.ts'
import type { Action, ClientMessage, JoinMessage, LookMessage, OpenRoom, ReactMessage, Room, ServerMessage } from '../shared/types.ts'
import { viewFor } from '../shared/view.ts'
import { questions } from './questions.ts'

type Attachment = {
  connectedAt: number
  playerId?: string // once they have joined
  joinedAt?: number
  taps?: Taps
  allowance?: Allowance // how many more messages they may send
  oversized?: number // how many messages were far too big
}

const LONGEST_MESSAGE = MAX_PHOTO_LENGTH + 1000

const tools: game.Tools = { questions, now: () => Date.now(), random: Math.random }

export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null
  /** What the open rooms list last heard from us, to avoid repeating it. */
  private listedAs = ''
  private listedAt = 0

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Phones send "ping" now and then. This answers without waking us up.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Room>('room')
      this.room = saved ? game.upgradeRoom(saved, tools) : null
      this.listedAs = (await ctx.storage.get<string>('listedAs')) ?? ''
    })
  }

  /** Returns false if this code is already in use. */
  async create(code: string, gameId: GameId): Promise<boolean> {
    if (this.room) return false
    this.room = game.createRoom(code, tools, gameId)
    await this.saveAndTellEveryone()
    return true
  }

  // ---------- Sockets ----------

  async fetch(): Promise<Response> {
    // Not a goodbye: the phone tries again in a few seconds.
    if (this.openSockets().length >= MAX_CONNECTIONS) return new Response('Too many connections', { status: 503 })

    const { 0: phone, 1: server } = new WebSocketPair()
    if (!this.room) {
      // Accept, then hang up. A browser can't see why it was refused, only why
      // it was hung up on. The plain accept is for sockets that may not sleep:
      // with the other one, this goodbye would arrive ten seconds late.
      server.accept()
      server.close(CLOSE.noRoom, 'No such room')
      return new Response(null, { status: 101, webSocket: phone })
    }
    this.ctx.acceptWebSocket(server)
    const connectedAt = Date.now()
    server.serializeAttachment({ connectedAt } satisfies Attachment)
    await this.wakeUpBy(connectedAt + UNJOINED_MS)
    return new Response(null, { status: 101, webSocket: phone })
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (socket.readyState !== WebSocket.OPEN) return // we hung up, but more was on its way
    if (!this.room) return socket.close(CLOSE.noRoom, 'No such room')
    const message = parseMessage(data)
    if (!this.isWithinLimits(socket, data, message) || !message) return

    // Nothing to save or schedule for these.
    if (message.type === 'react') return this.react(socket, message)

    // What someone has written so far, in case their phone drops out. The others
    // don't have to hear about that.
    const isDraft = message.type === 'sheet' && !message.isDone && !game.isReady(this.room, playerOn(socket) ?? '')

    try {
      if (message.type === 'join') {
        if (!(await this.join(socket, message))) return // no good token, or already in
      } else if (message.type === 'look') {
        if (!(await this.changeLook(socket, message))) return // too late, or not a duck
      } else if (!(await this.act(socket, message))) return // not in the room
    } catch (error) {
      if (!(error instanceof game.GameError)) throw error
      send(socket, { type: 'error', message: error.message })
      if (message.type === 'join') socket.close(CLOSE.full, 'Room is full')
      return
    }
    if (isDraft) return this.ctx.storage.put('room', this.room)
    // The last one out closes the room.
    if (this.room.players.length === 0) return this.deleteRoom()
    await this.saveAndTellEveryone()
    // Someone who has just answered, or came back, hasn't seen the heckles yet.
    if ((message.type === 'answer' || message.type === 'join') && this.room) this.sendReactions([socket])
  }

  /**
   * Counts every message, also useless ones. The count is kept on the socket,
   * like the taps below: that costs no storage and survives sleeping.
   */
  private isWithinLimits(socket: WebSocket, data: string | ArrayBuffer, message: ClientMessage | null): boolean {
    const now = Date.now()
    const attachment = attachmentOf(socket) ?? { connectedAt: now }
    const kind = message?.type === 'join' ? 'join' : message?.type === 'react' ? 'heckle' : 'other'
    const { verdict, allowance } = judgeMessage(attachment.allowance ?? null, kind, attachment.playerId !== undefined, now)
    const oversized = (attachment.oversized ?? 0) + (sizeOf(data) > LONGEST_MESSAGE ? 1 : 0)
    socket.serializeAttachment({ ...attachment, allowance, oversized } satisfies Attachment)
    if (verdict === 'hangUp' || oversized >= MOST_OVERSIZED_MESSAGES) socket.close(CLOSE.tooMuch, 'Too many messages')
    return verdict === 'ok'
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    await this.socketGone(socket)
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.socketGone(socket)
  }

  private async socketGone(socket: WebSocket): Promise<void> {
    const playerId = playerOn(socket)
    if (!this.room || !playerId) return
    // The same player may have come back on a new socket already.
    const isStillHere = this.socketsOf(playerId).some((other) => other !== socket)
    if (!isStillHere) game.setConnected(this.room, playerId, false, tools)
    await this.saveAndTellEveryone()
  }

  private socketsOf(playerId: string): WebSocket[] {
    return this.openSockets().filter((socket) => playerOn(socket) === playerId)
  }

  private openSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN)
  }

  // ---------- What players do ----------

  private async join(socket: WebSocket, message: JoinMessage): Promise<boolean> {
    if (typeof message.token !== 'string' || message.token.length < 16 || playerOn(socket)) return false
    const photo = isPhoto(message.photo) ? message.photo : null
    // Phones reconnect by themselves, so coming back doesn't keep a room open.
    const isNew = !this.room!.players.some((player) => player.token === message.token)
    const player = game.join(this.room!, message.token, String(message.name), photo !== null, tools, message.duck)
    const now = Date.now()
    if (isNew) this.room!.lastActionAt = now
    socket.serializeAttachment({ connectedAt: now, ...attachmentOf(socket), playerId: player.id, joinedAt: now } satisfies Attachment)

    // Photos are big, so each is stored and sent once, apart from the room.
    const photos = await this.ctx.storage.list<string>({ prefix: 'photo:' })
    const oldPhoto = photos.get(`photo:${player.id}`) ?? null
    for (const [key, value] of photos) {
      const playerId = key.slice('photo:'.length)
      if (game.findPlayer(this.room!, playerId)?.hasPhoto) send(socket, { type: 'photo', playerId, photo: value })
    }
    // A phone that comes back during a game keeps the look it had.
    const isAllowed = oldPhoto === null || this.room!.phase === 'lobby'
    if (player.hasPhoto && photo && photo !== oldPhoto && isAllowed) await this.setPhoto(player.id, photo)
    if (!player.hasPhoto && oldPhoto) await this.setPhoto(player.id, null)
    return true
  }

  private async changeLook(socket: WebSocket, { duck, photo }: LookMessage): Promise<boolean> {
    const player = game.findPlayer(this.room!, playerOn(socket) ?? '')
    if (!player) return false
    if (photo && !isPhoto(photo)) return false
    const hasPhoto = photo === undefined ? player.hasPhoto : photo !== null
    if (!game.changeLook(this.room!, player.id, duck, hasPhoto)) return false
    this.room!.lastActionAt = Date.now()
    if (photo !== undefined) await this.setPhoto(player.id, photo)
    return true
  }

  private async setPhoto(playerId: string, photo: string | null): Promise<void> {
    if (photo === null) {
      await this.ctx.storage.delete(`photo:${playerId}`)
      return
    }
    await this.ctx.storage.put(`photo:${playerId}`, photo)
    this.sendToAll({ type: 'photo', playerId, photo })
  }

  private async act(socket: WebSocket, action: Action): Promise<boolean> {
    const playerId = playerOn(socket)
    if (!playerId || !game.findPlayer(this.room!, playerId)) return false
    game.handleAction(this.room!, playerId, action, tools)
    this.room!.lastActionAt = Date.now()

    // Hang up on anyone who is no longer in the room.
    for (const other of this.openSockets()) {
      const otherId = playerOn(other)
      if (!otherId || game.findPlayer(this.room!, otherId)) continue
      const [code, reason] = otherId === playerId ? [CLOSE.left, 'You left'] : [CLOSE.removed, 'Removed by the host']
      other.close(code, reason)
      await this.ctx.storage.delete(`photo:${otherId}`)
    }
    return true
  }

  // ---------- Heckling answers ----------

  /**
   * Taps live in the attachments of the sockets. Those survive when the object
   * sleeps, unlike variables, and don't count as storage.
   */
  private react(socket: WebSocket, { answerId, reaction }: ReactMessage): void {
    const room = this.room!
    const attachment = attachmentOf(socket)
    if (!attachment?.playerId || !game.findPlayer(room, attachment.playerId)) return
    if (!room.settings.heckles || !mayHeckle(room, attachment.playerId)) return
    if (reaction !== null && !isReaction(reaction)) return
    const row = answersToHeckle(room).find(({ id }) => id === answerId)
    if (!row || row.playerIds.includes(attachment.playerId)) return // not your own

    const taps = tap(attachment.taps ?? null, roundName(room), row.id, reaction, Date.now())
    if (!taps) return // tapped too much
    socket.serializeAttachment({ ...attachment, taps } satisfies Attachment)
    this.sendReactions(this.openSockets(), row.playerIds, reaction)
  }

  /** Tells phones the counts. Those of `authors` also get to hear the new one. */
  private sendReactions(sockets: WebSocket[], authors: string[] = [], reaction: Reaction | null = null): void {
    const room = this.room!
    // Someone with the game open twice still counts once: their latest taps.
    const byPlayer = new Map<string, Taps>()
    for (const socket of this.openSockets()) {
      const { playerId, taps } = attachmentOf(socket) ?? {}
      if (playerId && taps && taps.at >= (byPlayer.get(playerId)?.at ?? 0)) byPlayer.set(playerId, taps)
    }
    const round = roundName(room)
    const answerIds = answersToHeckle(room).map(({ id }) => id)
    const counts = countReactions([...byPlayer.values()], round, answerIds)
    for (const socket of sockets) {
      const playerId = playerOn(socket)
      if (!playerId || !mayHeckle(room, playerId)) continue
      const own = byPlayer.get(playerId)
      const yours = own?.round === round ? own.byAnswer : {}
      send(socket, { type: 'reactions', counts, yours, heard: authors.includes(playerId) ? reaction : null })
    }
  }

  // ---------- Time ----------

  /** Called by the open rooms list when it hasn't heard from us. */
  async checkPresence(): Promise<void> {
    await this.alarm()
  }

  /** For counting the open rooms: closes this one first if its time is up. */
  async isStillOpen(): Promise<boolean> {
    return this.room !== null && !(await this.closeIfOver())
  }

  async alarm(): Promise<void> {
    if (!this.room) return
    this.hangUpOnSilentPhones()
    this.hangUpOnUnjoined()
    this.noticeMissingPhones()
    if (await this.closeIfOver()) return

    game.checkClock(this.room, tools)
    await this.saveAndTellEveryone()
  }

  /** A room ends when everyone is long gone, or when they are here but nobody does anything. */
  private async closeIfOver(): Promise<boolean> {
    const room = this.room!
    const lastLeftAt = Math.max(0, ...room.players.map((player) => player.disconnectedAt ?? 0))
    const isEmpty = !room.players.some((player) => player.connected) && Date.now() - lastLeftAt >= EMPTY_ROOM_MS
    const isIdle = Date.now() - room.lastActionAt >= IDLE_ROOM_MS
    if (!isEmpty && !isIdle) return false
    for (const socket of this.openSockets()) socket.close(CLOSE.idle, 'Nobody did anything for too long')
    await this.deleteRoom()
    return true
  }

  /** Connected, but never joined. */
  private hangUpOnUnjoined(): void {
    for (const socket of this.openSockets()) {
      if (!playerOn(socket) && Date.now() - connectedAt(socket) >= UNJOINED_MS) socket.close(4408, 'Never joined')
    }
  }

  /** A locked phone or lost signal doesn't close the socket, it just goes quiet. */
  private hangUpOnSilentPhones(): void {
    for (const socket of this.openSockets()) {
      const attachment = attachmentOf(socket)
      if (!attachment?.playerId) continue
      const { playerId, joinedAt = attachment.connectedAt } = attachment
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? joinedAt
      if (Date.now() - lastPing < STALE_MS) continue
      socket.close(4408, 'No sign of life')
      if (this.socketsOf(playerId).length === 0) game.setConnected(this.room!, playerId, false, tools)
    }
  }

  /**
   * When the server restarts, all sockets are gone but nobody told us. Anyone
   * who is still there reconnects within seconds.
   */
  private noticeMissingPhones(): void {
    for (const player of this.room!.players) {
      if (player.connected && this.socketsOf(player.id).length === 0) game.setConnected(this.room!, player.id, false, tools)
    }
  }

  /** An object has one alarm, so set it for whatever comes first. */
  private async setAlarm(room: Room): Promise<void> {
    const times: number[] = []
    const goneAt = game.hostGoneAt(room)
    const due = game.dueAt(room)
    if (due !== null) times.push(due)
    if (goneAt !== null) times.push(goneAt)
    const someoneIsHere = room.players.some((player) => player.connected)
    const lastLeftAt = Math.max(0, ...room.players.map((player) => player.disconnectedAt ?? 0))
    times.push(someoneIsHere ? Date.now() + STALE_MS : (lastLeftAt || Date.now()) + EMPTY_ROOM_MS)
    times.push(room.lastActionAt + IDLE_ROOM_MS)
    for (const socket of this.openSockets()) if (!playerOn(socket)) times.push(connectedAt(socket) + UNJOINED_MS)
    await this.ctx.storage.setAlarm(Math.min(...times))
  }

  /** Only sets the alarm if it would come too late, because that writes a row. */
  private async wakeUpBy(time: number): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm()
    if (alarm === null || alarm > time) await this.ctx.storage.setAlarm(time)
  }

  private async deleteRoom(): Promise<void> {
    const { code } = this.room!
    if (this.listedAs) await this.ctx.exports.OpenRoomsObject.getByName('list').remove(code)
    await this.ctx.exports.RoomLimitsObject.getByName('limits').release(code)
    this.room = null
    this.listedAs = ''
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  // ---------- Saving and telling ----------

  private async saveAndTellEveryone(): Promise<void> {
    const room = this.room!
    await this.ctx.storage.put('room', room)
    await this.setAlarm(room)
    const now = Date.now()
    for (const socket of this.openSockets()) {
      const playerId = playerOn(socket)
      if (playerId && game.findPlayer(room, playerId)) send(socket, { type: 'room', room: viewFor(room, playerId, now), build: BUILD })
    }
    await this.updateOpenRoomsList(room)
  }

  private async updateOpenRoomsList(room: Room): Promise<void> {
    const playerCount = room.players.filter((player) => player.connected).length
    const entry: OpenRoom | null =
      room.settings.isPublic && playerCount > 0
        ? {
            code: room.code,
            game: room.game,
            hostName: game.findPlayer(room, room.hostId ?? '')?.name ?? '',
            playerCount,
            isPlaying: room.phase !== 'lobby' && room.phase !== 'awards',
          }
        : null
    const listAs = entry ? JSON.stringify(entry) : ''
    const isRefreshDue = entry !== null && Date.now() - this.listedAt > LIST_REFRESH_MS / 2
    if (listAs === this.listedAs && !isRefreshDue) return

    if (listAs !== this.listedAs) await this.ctx.storage.put('listedAs', listAs)
    this.listedAs = listAs
    this.listedAt = Date.now()
    const openRooms = this.ctx.exports.OpenRoomsObject.getByName('list')
    if (entry) await openRooms.put(entry)
    else await openRooms.remove(room.code)
  }

  private sendToAll(message: ServerMessage): void {
    for (const socket of this.openSockets()) if (playerOn(socket)) send(socket, message)
  }
}

/** A different one for every question, also when one is skipped, and for every category. */
function roundName(room: Room): string {
  if (room.game === 'words') return `${room.gamesStarted}-${room.words.rounds.length}-${room.words.reviewing}`
  return `${room.gamesStarted}-${room.askedThisGame.length}`
}

function attachmentOf(socket: WebSocket): Attachment | null {
  return socket.deserializeAttachment() as Attachment | null
}

function playerOn(socket: WebSocket): string | null {
  return attachmentOf(socket)?.playerId ?? null
}

function connectedAt(socket: WebSocket): number {
  return attachmentOf(socket)?.connectedAt ?? 0
}

function sizeOf(data: string | ArrayBuffer): number {
  return typeof data === 'string' ? data.length : data.byteLength
}

function send(socket: WebSocket, message: ServerMessage): void {
  try {
    socket.send(JSON.stringify(message))
  } catch {
    // The phone hung up a moment ago; webSocketClose will deal with it.
  }
}

function parseMessage(data: string | ArrayBuffer): ClientMessage | null {
  if (typeof data !== 'string' || data.length > LONGEST_MESSAGE) return null
  try {
    const message = JSON.parse(data)
    return typeof message?.type === 'string' ? message : null
  } catch {
    return null
  }
}

function isPhoto(photo: unknown): photo is string {
  return typeof photo === 'string' && photo.length <= MAX_PHOTO_LENGTH && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)
}
