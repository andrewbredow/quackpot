// What this browser remembers between visits.

import { isDuck } from '../shared/ducks.ts'

type Key = 'token' | 'name' | 'photo' | 'duck' | 'room' | 'sound' | 'homeScreenTip' | 'refresh'

export function load(key: Key): string | null {
  try {
    return localStorage.getItem(`quackpot.${key}`)
  } catch {
    return null // storage can be blocked, for example in a private window
  }
}

export function save(key: Key, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(`quackpot.${key}`)
    else localStorage.setItem(`quackpot.${key}`, value)
  } catch {
    // The game still works, it just won't remember.
  }
}

/** The duck this player chose, or null if they never did. */
export function loadDuck(): number | null {
  const duck = Number(load('duck') ?? NaN)
  return isDuck(duck) ? duck : null
}

let token: string | null = null

/** A random secret that lets this browser return to a game as the same player. */
export function getToken(): string {
  token ??= load('token')
  if (!token) {
    // crypto.randomUUID would be simpler, but doesn't exist on plain http pages.
    const numbers = crypto.getRandomValues(new Uint32Array(4))
    token = [...numbers].map((number) => number.toString(36).padStart(7, '0')).join('')
    save('token', token)
  }
  return token
}
