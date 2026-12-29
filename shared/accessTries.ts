// How many wrong access codes one address may try. Plain functions, so the
// tests can use them; worker/AccessTriesObject.ts remembers the counts.

import { MOST_WRONG_TRIES, TRIES_WINDOW_MS } from './config.ts'

export type Tries = { wrong: number; startedAt: number }

export type Verdict = {
  isAllowed: boolean
  tries: Tries | null // to remember from now on
  hasChanged: boolean // only then is it worth saving
  waitMs: number // how long until the next try, when not allowed
}

/**
 * Judges one try. Once an address is over the limit even the right code is
 * refused, or guessing could simply go on until it works.
 */
export function judgeTry(saved: Tries | null, isRight: boolean, now: number): Verdict {
  const isOld = saved !== null && now - saved.startedAt >= TRIES_WINDOW_MS
  const tries = isOld ? null : saved
  if (tries && tries.wrong >= MOST_WRONG_TRIES) {
    return { isAllowed: false, tries, hasChanged: false, waitMs: tries.startedAt + TRIES_WINDOW_MS - now }
  }
  if (isRight) return { isAllowed: true, tries, hasChanged: false, waitMs: 0 }
  const counted = { wrong: (tries?.wrong ?? 0) + 1, startedAt: tries?.startedAt ?? now }
  return { isAllowed: true, tries: counted, hasChanged: true, waitMs: 0 }
}

/**
 * Who a try counts for. A home gets a whole range of IPv6 addresses, one or
 * more for every phone, so those are counted by the part they share. Someone
 * without an address (that doesn't happen on Cloudflare) shares one count with
 * all others like that.
 */
export function addressKey(ip: string | null): string {
  if (!ip) return 'unknown'
  if (!ip.includes(':')) return ip
  // "2001:db8::1" leaves out zeros; write them back before taking the first half.
  const [start, end] = ip.toLowerCase().split('::')
  const groups = start ? start.split(':') : []
  const endGroups = end ? end.split(':') : []
  if (ip.includes('::')) while (groups.length + endGroups.length < 8) groups.push('0')
  return [...groups, ...endGroups]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')
}

export function waitMessage(waitMs: number): string {
  return `Too many wrong codes. Please try again in ${inMinutes(waitMs)}.`
}

/** Like "1 minute" or "12 minutes", rounded up. */
export function inMinutes(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}
