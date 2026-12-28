// The numbers and presets that are easy to change your mind about.

import type { Settings } from './types.ts'

export const MAX_PLAYERS = 20
export const NORMAL_ROUNDS = 10
export const FINAL_ROUND = NORMAL_ROUNDS + 1

export const WAGERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const FINAL_WAGERS = [0, 10, 20]

export const ANSWER_SECONDS_CHOICES = [15, 20, 30, 45, 60, 90]
export const DEFAULT_TYPED_SECONDS = 30
export const DEFAULT_CHOICE_SECONDS = 20
export const VOTE_SECONDS = 20
export const FINAL_WAGER_SECONDS = 25

// A little suspense between the last answer and the results.
export const CALCULATING_MS = 3000
// Once everyone has voted, the votes stay on screen this long.
export const VOTE_HOLD_MS = 2000
// If the host doesn't go on after the results, the game does it by itself.
export const AUTO_NEXT_MS = 60_000
export const AUTO_NEXT_WARNING_SECONDS = 10 // from here on everyone sees the countdown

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
export const FAMILY_CATEGORIES = ['Animals', 'Geography', 'Cartoon & Animations', 'General Knowledge']

export const DEFAULT_SETTINGS: Settings = {
  mode: 'typed',
  trueFalse: true,
  answerSeconds: DEFAULT_TYPED_SECONDS,
  category: MIXED,
  difficulty: 'mixed',
  winnerPicks: true,
  heckles: true, // a new room asks data/humor.json instead
  isPublic: true, // the access code already keeps strangers out
}
