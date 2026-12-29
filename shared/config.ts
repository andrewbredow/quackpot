// The numbers and presets that are easy to change your mind about.

import type { Settings } from './types.ts'

export const MAX_PLAYERS = 20
// How many questions a game can have, before the final.
export const ROUNDS_CHOICES = [5, 10, 15]


/** How many of each helper a player has: one for every five questions, not counting the final. */
export const helpersFor = (rounds: number) => Math.max(1, Math.floor(rounds / 5))

export const ANSWER_SECONDS_CHOICES = [15, 20, 30, 45, 60, 90]
export const DEFAULT_TYPED_SECONDS = 30
export const DEFAULT_CHOICE_SECONDS = 20
export const VOTE_SECONDS = 20
export const FINAL_WAGER_SECONDS = 25

// Before the first question, and before that of the final.
export const COUNTDOWN_MS = 3000
// Then the vote starts by itself.
export const FINAL_INTRO_MS = 3000
// A little suspense between the last answer and the results.
export const CALCULATING_MS = 3000
// Once everyone has voted, the votes stay on screen this long.
export const VOTE_HOLD_MS = 2000

// Phones send whatever is on screen when their own timer hits zero.
// The server waits this much longer so those answers still arrive in time.
export const GRACE_MS = 1500

// If the host is gone this long, someone else becomes host.
export const HOST_GONE_MS = 60_000
// A phone sends a "ping" this often. Locked phones go quiet without
// hanging up, so after STALE_MS of silence we call them disconnected.
export const PING_MS = 8_000
export const STALE_MS = 25_000
// A listed room reports in this often. The open rooms list drops a room it
// hasn't heard from for twice as long, for example after a server restart.
export const LIST_REFRESH_MS = 60_000
// An empty room is deleted after this long.
export const EMPTY_ROOM_MS = 30 * 60_000

export const MAX_NAME_LENGTH = 14
export const MAX_ANSWER_LENGTH = 80
export const MAX_PHOTO_LENGTH = 60_000

// Special values for settings.category, next to the real category names.
export const MIXED = 'mixed'
export const FAMILY = 'family'
// These go by Open Trivia DB's own names, see groups.ts.
/** Only when you pick them yourself: never part of a mix, nor used to fill one up. */
export const NOT_IN_MIXES = ['Video Games', 'Japanese Anime & Manga']
/** The setup screen describes these in words, see CategorySelect.tsx. */
export const FAMILY_CATEGORIES = ['Animals', 'Geography', 'Cartoon & Animations', 'General Knowledge']

export const DEFAULT_SETTINGS: Settings = {
  rounds: 10,
  mode: 'typed',
  trueFalse: true,
  answerSeconds: DEFAULT_TYPED_SECONDS,
  category: MIXED,
  difficulty: 'mixed',
  winnerPicks: true,
  heckles: true, // a new room asks data/humor.json instead
  isPublic: true, // the access code already keeps strangers out
}

/** What you can bet on the final. Less in a short game, or only the final would count. */
export function finalWagersFor(rounds: number): number[] {
  return rounds <= 5 ? [0, 5, 10] : [0, 10, 20]
}

/** The wagers of a game: one for each question. */
export function wagersFor(rounds: number): number[] {
  return Array.from({ length: rounds }, (_, index) => index + 1)
}
