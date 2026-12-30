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

// ---------- Quackronym ----------

/** The letters that enough words start with. */
export const WORD_LETTERS = [...'ABCDEFGHIJKLMNOPRSTW']
export const WORD_ROUNDS_CHOICES = [1, 2, 3, 4]
/** With three it's a mini game. */
export const WORD_CATEGORIES_CHOICES = [3, 6, 9, 12]
export const MINI_GAME = 3
/** How long a list of that many gets, until the host picks another time. */
export const WORD_DEFAULT_SECONDS: Record<number, number> = { 3: 45, 6: 90, 9: 150, 12: 180 }
export const WORD_SECONDS_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240, 300]
/** Long enough to see the egg, the letter and the joke. */
export const LETTER_MS = 5000
/** The letter comes out this long after the start. */
export const LETTER_SHOWS_MS = 1800
export const MAX_WORD_LENGTH = 40

// ---------- Safety limits ----------
// They keep a prank or a broken phone from using up the free plan. Normal
// players should never notice them. "Address" means a home's internet address,
// so a whole party on the same wifi shares one.

// Messages, for each connection. Think of a jar: it starts with this many
// tokens, every message takes one, and it slowly fills up again. With an empty
// jar, messages are ignored. See messageLimit.ts.
export const MESSAGE_BURST = 30
export const MESSAGES_PER_MINUTE = 60
/** Heckles can't take the last ones, so that there is always room for an answer or a bet. */
export const KEPT_FREE_FOR_ANSWERS = 10
/** Hang up after this many ignored messages. High, because someone hammering the heckle buttons gets to several hundred. */
export const MOST_IGNORED_MESSAGES = 1000
/** The same before joining, when a real phone only ever sends one message. */
export const MOST_IGNORED_BEFORE_JOINING = 10
/** Hang up after this many messages that are bigger than any photo. */
export const MOST_OVERSIZED_MESSAGES = 3

// Rooms. See roomLimits.ts.
export const MAX_OPEN_ROOMS = 10
export const MAX_NEW_ROOMS = 10 // per address, within NEW_ROOMS_WINDOW_MS
export const NEW_ROOMS_WINDOW_MS = 60 * 60_000
/**
 * Per room. More than there are players: when everyone loses their signal and
 * comes back at once, the 20 old connections stay around for up to STALE_MS.
 */
export const MAX_CONNECTIONS = 50
/** Someone who connects to a room but doesn't join is hung up on after this long. */
export const UNJOINED_MS = 5 * 60_000
/** A room closes when no player has done anything for this long, even with phones connected. */
export const IDLE_ROOM_MS = 60 * 60_000

// Wrong access codes, per address. See accessTries.ts.
export const MOST_WRONG_TRIES = 30
export const TRIES_WINDOW_MS = 10 * 60_000

// ---------- Sizes ----------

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
  words: { rounds: 3, categories: 12, seconds: 180, stackingPoints: true },
}

/** What you can bet on the final. Less in a short game, or only the final would count. */
export function finalWagersFor(rounds: number): number[] {
  return rounds <= 5 ? [0, 5, 10] : [0, 10, 20]
}

/** The wagers of a game: one for each question. */
export function wagersFor(rounds: number): number[] {
  return Array.from({ length: rounds }, (_, index) => index + 1)
}
