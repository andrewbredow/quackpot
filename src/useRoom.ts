// The live connection to a room. The server sends the whole room after every
// change; React draws whatever came last. The phone never works out rules or
// scores by itself.

import { useEffect, useRef, useState } from 'react'
import { IDLE_ROOM_MS, PING_MS } from '../shared/config.ts'
import { CLOSE } from '../shared/types.ts'
import type { Reaction, ReactionCounts } from '../shared/reactions.ts'
import type { Action, ClientMessage, JoinMessage, RoomView, ServerMessage } from '../shared/types.ts'
import { noteServerBuild } from './refresh.ts'
import { playReaction } from './sound.ts'
import { getToken, load, loadDuck, save } from './storage.ts'

const PONG_TIMEOUT_MS = 4000
const SMALL_SHIFT_MS = 250

const GOODBYES: Record<number, string> = {
  [CLOSE.noRoom]: 'There is no room with that code. It may have closed.',
  [CLOSE.full]: 'This room is full.',
  [CLOSE.removed]: 'The host removed you from the room.',
  [CLOSE.left]: '',
  [CLOSE.idle]: `Not a quack for ${IDLE_ROOM_MS / 60_000} minutes, so the ducks went home and the room closed. Start a new one any time!`,
  [CLOSE.tooMuch]: 'That was too much quacking at once, so we lost you. You can join again.',
}

export type Look = { duck: number; photo: string | null }

/** Heckles on the answers to the current question. */
export type Reactions = { counts: ReactionCounts; yours: Record<string, Reaction> }
const NO_REACTIONS: Reactions = { counts: {}, yours: {} }

export type RoomConnection = {
  room: RoomView | null
  /** When the current countdown ends, on this phone's own clock. */
  endsAt: number | null
  photos: Record<string, string>
  isConnected: boolean
  /** Set when we're out of the room for good. Empty text means the player chose to leave. */
  goodbye: string | null
  error: string | null
  reactions: Reactions
  send: (action: Action) => void
  react: (answerId: string, reaction: Reaction | null) => void
  changeLook: (look: Look, isNewPhoto: boolean) => void
}

export function useRoom(code: string): RoomConnection {
  const [room, setRoom] = useState<RoomView | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [isConnected, setIsConnected] = useState(false)
  const [goodbye, setGoodbye] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reactions, setReactions] = useState(NO_REACTIONS)
  const socketRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    let socket: WebSocket | null = null
    let isDone = false
    let failures = 0
    let reconnectTimer = 0
    let pongTimer = 0
    let subject = ''
    let yourDuck = 0

    function connect() {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
      const mySocket = new WebSocket(`${protocol}://${location.host}/api/rooms/${code}/socket`)
      socket = mySocket
      socketRef.current = mySocket

      mySocket.onopen = () => {
        const join: JoinMessage = { type: 'join', token: getToken(), name: load('name') ?? '', photo: load('photo'), duck: loadDuck() }
        mySocket.send(JSON.stringify(join))
      }
      mySocket.onmessage = (event) => {
        clearTimeout(pongTimer) // any message proves the connection works
        if (event.data === 'pong') return
        const message: ServerMessage = JSON.parse(event.data)
        if (message.type === 'room') {
          noteServerBuild(message.build)
          failures = 0
          setRoom(message.room)
          yourDuck = message.room.players.find((player) => player.id === message.room.youId)?.duck ?? 0
          const { question, words, roundNumber } = message.room
          const newSubject = `${question?.text} ${roundNumber} ${words?.review?.number}`
          if (newSubject !== subject) setReactions(NO_REACTIONS) // a new question or category
          subject = newSubject
          const { timeLeftMs } = message.room
          const newEnd = timeLeftMs === null ? null : performance.now() + timeLeftMs
          // Messages take a little more or less time to arrive. Don't let the
          // time bar jump for that.
          setEndsAt((oldEnd) => (oldEnd !== null && newEnd !== null && Math.abs(newEnd - oldEnd) < SMALL_SHIFT_MS ? oldEnd : newEnd))
          setIsConnected(true)
          setError(null)
        } else if (message.type === 'photo') {
          setPhotos((photos) => ({ ...photos, [message.playerId]: message.photo }))
        } else if (message.type === 'reactions') {
          setReactions({ counts: message.counts, yours: message.yours })
          if (message.heard) playReaction(message.heard, yourDuck)
        } else {
          setError(message.message)
        }
      }
      mySocket.onclose = (event) => {
        // Ignore a socket we have already replaced.
        if (isDone || socket !== mySocket) return
        setIsConnected(false)
        if (event.code in GOODBYES) {
          isDone = true
          setGoodbye(GOODBYES[event.code])
          return
        }
        failures++
        reconnectTimer = window.setTimeout(connect, Math.min(500 * failures, 4000))
      }
    }

    function reconnectNow() {
      clearTimeout(reconnectTimer)
      clearTimeout(pongTimer)
      const old = socket
      socket = null
      old?.close()
      setIsConnected(false)
      connect()
    }

    /** After a phone wakes up, a dead socket can still look open. A ping finds out. */
    function checkConnection() {
      if (isDone || socket?.readyState === WebSocket.CONNECTING) return
      if (socket?.readyState !== WebSocket.OPEN) return reconnectNow()
      socket.send('ping')
      clearTimeout(pongTimer)
      pongTimer = window.setTimeout(reconnectNow, PONG_TIMEOUT_MS)
    }
    function onVisible() {
      if (document.visibilityState === 'visible') checkConnection()
    }

    // Wait a tick: in development React runs every effect twice, and this
    // way the first run is cancelled before it opens a socket.
    reconnectTimer = window.setTimeout(connect, 0)
    const pingTimer = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) checkConnection()
    }, PING_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', checkConnection)

    return () => {
      isDone = true
      clearTimeout(reconnectTimer)
      clearTimeout(pongTimer)
      clearInterval(pingTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', checkConnection)
      socket?.close()
    }
  }, [code])

  function sendMessage(message: ClientMessage) {
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify(message))
  }
  const react = (answerId: string, reaction: Reaction | null) => sendMessage({ type: 'react', answerId, reaction })

  /**
   * Remembered first. Choosing a photo can put the page to sleep, and then the
   * new look goes along when the phone reconnects.
   */
  function changeLook({ duck, photo }: Look, isNewPhoto: boolean) {
    save('duck', String(duck))
    save('photo', photo)
    sendMessage({ type: 'look', duck, ...(isNewPhoto && { photo }) })
  }

  return { room, endsAt, photos, isConnected, goodbye, error, reactions, send: sendMessage, react, changeLook }
}
