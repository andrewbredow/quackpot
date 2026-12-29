// How many rooms can be open, and how many new ones an address may start.
// Plain functions, so the tests can use them; worker/RoomLimitsObject.ts
// remembers the counts.

import { inMinutes } from './accessTries.ts'
import { MAX_NEW_ROOMS, MAX_OPEN_ROOMS, NEW_ROOMS_WINDOW_MS } from './config.ts'

export type RoomCounts = {
  open: Record<string, number> // when each open room was made, by room code
  made: Record<string, number[]> // when each address made its rooms, the last hour only
}

export type Refusal = 'tooManyOpen' | 'tooManyFromYou'
export type RoomVerdict = {
  verdict: 'ok' | 'codeTaken' | Refusal
  waitMs: number // how long until this address may try again, for tooManyFromYou
  counts: RoomCounts // to remember from now on, when the verdict is ok
}

export function judgeNewRoom(saved: RoomCounts | null, code: string, address: string, now: number): RoomVerdict {
  const counts = forgetOld(saved ?? { open: {}, made: {} }, now)
  const yours = counts.made[address] ?? []
  if (yours.length >= MAX_NEW_ROOMS) return { verdict: 'tooManyFromYou', waitMs: yours[0] + NEW_ROOMS_WINDOW_MS - now, counts }
  if (Object.keys(counts.open).length >= MAX_OPEN_ROOMS) return { verdict: 'tooManyOpen', waitMs: 0, counts }
  if (code in counts.open) return { verdict: 'codeTaken', waitMs: 0, counts }
  return {
    verdict: 'ok',
    waitMs: 0,
    counts: { open: { ...counts.open, [code]: now }, made: { ...counts.made, [address]: [...yours, now] } },
  }
}

/** Without these rooms, and without what is over an hour old. */
export function closeRooms(saved: RoomCounts, codes: string[], now: number): RoomCounts {
  const { open, made } = forgetOld(saved, now)
  return { open: Object.fromEntries(Object.entries(open).filter(([code]) => !codes.includes(code))), made }
}

function forgetOld({ open, made }: RoomCounts, now: number): RoomCounts {
  const recent = Object.entries(made)
    .map(([address, times]) => [address, times.filter((time) => now - time < NEW_ROOMS_WINDOW_MS)] as const)
    .filter(([, times]) => times.length > 0)
  return { open, made: Object.fromEntries(recent) }
}

export function refusalMessage(refusal: Refusal, waitMs: number): string {
  if (refusal === 'tooManyOpen') return 'The pond is full: there are too many games going on right now. Please try again a little later, or join an open room.'
  return `That’s a lot of new rooms! Let the ducks catch their breath and try again in ${inMinutes(waitMs)}.`
}
