// One game room. Cloudflare runs one of these objects per room code, and all
// phones in the room are connected to it by WebSocket.
//
// The object can be put to sleep at any moment to save money ("hibernation").
// The sockets stay open meanwhile, but variables are lost. So:
//   - the room is saved to storage after every change, and read back on wake-up
//   - timers are alarms, because an alarm wakes the object and setTimeout doesn't
//   - who is on a socket is stored on the socket itself (its "attachment")

import { DurableObject } from 'cloudflare:workers'
import { EMPTY_ROOM_MS, GRACE_MS, LIST_REFRESH_MS, MAX_PHOTO_LENGTH, STALE_MS } from '../shared/config.ts'
import * as game from '../shared/game.ts'
import { CLOSE } from '../shared/types.ts'
import type { ClientMessage, JoinMessage, OpenRoom, Room, ServerMessage } from '../shared/types.ts'
import { viewFor } from '../shared/view.ts'
import { questions } from './questions.ts'

type Attachment = { playerId: string; joinedAt: number }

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
  async create(code: string): Promise<boolean> {
    if (this.room) return false
    this.room = game.createRoom(code, tools)
    await this.saveAndTellEveryone()
    return true
  }

  // ---------- Sockets ----------

  async fetch(): Promise<Response> {
    const { 0: phone, 1: server } = new WebSocketPair()
    // Accept even if there is no such room. A browser can't see why it was
    // refused, only why it was hung up on, so webSocketMessage does that.
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: phone })
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.room) return socket.close(CLOSE.noRoom, 'No such room')
    const message = parseMessage(data)
    if (!message) return

    try {
      if (message.type === 'join') await this.join(socket, message)
      else await this.act(socket, message)
    } catch (error) {
      if (!(error instanceof game.GameError)) throw error
      send(socket, { type: 'error', message: error.message })
      if (message.type === 'join') socket.close(CLOSE.full, 'Room is full')
      return
    }
    // The last one out closes the room.
    if (this.room.players.length === 0) await this.deleteRoom()
    else await this.saveAndTellEveryone()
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

  private async join(socket: WebSocket, message: JoinMessage): Promise<void> {
    if (typeof message.token !== 'string' || message.token.length < 16 || playerOn(socket)) return
    const photo = isPhoto(message.photo) ? message.photo : null
    const player = game.join(this.room!, message.token, String(message.name), photo !== null, tools)
    socket.serializeAttachment({ playerId: player.id, joinedAt: Date.now() } satisfies Attachment)

    // Photos are big, so each is stored and sent once, apart from the room.
    if (photo) {
      await this.ctx.storage.put(`photo:${player.id}`, photo)
      this.sendToAll({ type: 'photo', playerId: player.id, photo })
    }
    const photos = await this.ctx.storage.list<string>({ prefix: 'photo:' })
    for (const [key, value] of photos) {
      const playerId = key.slice('photo:'.length)
      const isInRoom = game.findPlayer(this.room!, playerId)
      if (isInRoom && playerId !== player.id) send(socket, { type: 'photo', playerId, photo: value })
    }
  }

  private async act(socket: WebSocket, action: Exclude<ClientMessage, JoinMessage>): Promise<void> {
    const playerId = playerOn(socket)
    if (!playerId || !game.findPlayer(this.room!, playerId)) return
    game.handleAction(this.room!, playerId, action, tools)

    // Hang up on anyone who is no longer in the room.
    for (const other of this.openSockets()) {
      const otherId = playerOn(other)
      if (!otherId || game.findPlayer(this.room!, otherId)) continue
      const [code, reason] = otherId === playerId ? [CLOSE.left, 'You left'] : [CLOSE.removed, 'Removed by the host']
      other.close(code, reason)
      await this.ctx.storage.delete(`photo:${otherId}`)
    }
  }

  // ---------- Time ----------

  /** Called by the open rooms list when it hasn't heard from us. */
  async checkPresence(): Promise<void> {
    await this.alarm()
  }

  async alarm(): Promise<void> {
    if (!this.room) return
    this.hangUpOnSilentPhones()
    this.noticeMissingPhones()

    const lastLeftAt = Math.max(0, ...this.room.players.map((player) => player.disconnectedAt ?? 0))
    const isEmpty = !this.room.players.some((player) => player.connected)
    if (isEmpty && Date.now() - lastLeftAt >= EMPTY_ROOM_MS) return this.deleteRoom()

    game.checkClock(this.room, tools)
    await this.saveAndTellEveryone()
  }

  /** A locked phone or lost signal doesn't close the socket, it just goes quiet. */
  private hangUpOnSilentPhones(): void {
    for (const socket of this.openSockets()) {
      const attachment = attachmentOf(socket)
      if (!attachment) continue
      const { playerId, joinedAt } = attachment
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
    if (room.deadline !== null) times.push(room.deadline + GRACE_MS)
    if (goneAt !== null) times.push(goneAt)
    const someoneIsHere = room.players.some((player) => player.connected)
    const lastLeftAt = Math.max(0, ...room.players.map((player) => player.disconnectedAt ?? 0))
    times.push(someoneIsHere ? Date.now() + STALE_MS : (lastLeftAt || Date.now()) + EMPTY_ROOM_MS)
    await this.ctx.storage.setAlarm(Math.min(...times))
  }

  private async deleteRoom(): Promise<void> {
    if (this.listedAs) await this.ctx.exports.OpenRoomsObject.getByName('list').remove(this.room!.code)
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
      if (playerId && game.findPlayer(room, playerId)) send(socket, { type: 'room', room: viewFor(room, playerId, now) })
    }
    await this.updateOpenRoomsList(room)
  }

  private async updateOpenRoomsList(room: Room): Promise<void> {
    const playerCount = room.players.filter((player) => player.connected).length
    const entry: OpenRoom | null =
      room.settings.isPublic && playerCount > 0
        ? {
            code: room.code,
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

function attachmentOf(socket: WebSocket): Attachment | null {
  return socket.deserializeAttachment() as Attachment | null
}

function playerOn(socket: WebSocket): string | null {
  return attachmentOf(socket)?.playerId ?? null
}

function send(socket: WebSocket, message: ServerMessage): void {
  try {
    socket.send(JSON.stringify(message))
  } catch {
    // The phone hung up a moment ago; webSocketClose will deal with it.
  }
}

function parseMessage(data: string | ArrayBuffer): ClientMessage | null {
  if (typeof data !== 'string' || data.length > MAX_PHOTO_LENGTH + 1000) return null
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
