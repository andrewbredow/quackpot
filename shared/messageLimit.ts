// How many messages a connection may send. Plain functions, so the tests can
// use them; worker/RoomObject.ts remembers the allowance on each socket.

import { KEPT_FREE_FOR_ANSWERS, MESSAGE_BURST, MESSAGES_PER_MINUTE, MOST_IGNORED_BEFORE_JOINING, MOST_IGNORED_MESSAGES } from './config.ts'

export type Allowance = {
  left: number // how many messages may still come right now
  ignored: number // how many were ignored; this slowly goes down again
  at: number // when we last counted
}

export type MessageKind = 'join' | 'heckle' | 'other'
export type MessageVerdict = 'ok' | 'ignore' | 'hangUp'

/** Judges one message. `saved` is null for the first one. */
export function judgeMessage(
  saved: Allowance | null,
  kind: MessageKind,
  hasJoined: boolean,
  now: number,
): { verdict: MessageVerdict; allowance: Allowance } {
  const { left, ignored, at } = saved ?? { left: MESSAGE_BURST, ignored: 0, at: now }
  // Worked out from the time that has passed, so nothing has to keep running.
  const earned = (Math.max(0, now - at) / 60_000) * MESSAGES_PER_MINUTE
  const allowance = { left: Math.min(MESSAGE_BURST, left + earned), ignored: Math.max(0, ignored - earned), at: now }

  const needed = kind === 'heckle' ? KEPT_FREE_FOR_ANSWERS + 1 : 1
  const isAllowed = allowance.left >= needed && (hasJoined || kind === 'join')
  if (isAllowed) {
    allowance.left--
    return { verdict: 'ok', allowance }
  }
  allowance.ignored++
  const most = hasJoined ? MOST_IGNORED_MESSAGES : MOST_IGNORED_BEFORE_JOINING
  return { verdict: allowance.ignored > most ? 'hangUp' : 'ignore', allowance }
}
