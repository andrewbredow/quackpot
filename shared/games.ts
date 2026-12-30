// The games on the home screen. Their names are only here, so that changing one
// is changing one line.

export const GAME_IDS = ['trivia', 'words'] as const
export type GameId = (typeof GAME_IDS)[number]

export const GAMES: Record<GameId, { name: string; tagline: string }> = {
  trivia: { name: 'Trivia', tagline: 'Bet big, answer right, or quack.' },
  words: { name: 'Quackronym', tagline: 'One letter, a list of categories, no copycats.' },
}

/** A room from before there was a choice is trivia. */
export function asGame(value: unknown): GameId {
  return GAME_IDS.find((id) => id === value) ?? 'trivia'
}
