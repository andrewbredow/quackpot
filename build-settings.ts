// Choices for the whole game, made when it is built. Players don't see them.
// Change one, then build or push again.

/**
 * Whose opinion counts on how hard a question is:
 *   'everyday'  ours, for people who aren't experts
 *   'original'  that of the sites the questions come from
 * Both stay in data/, so you can switch back at any time.
 */
export const DIFFICULTY_RATINGS: 'everyday' | 'original' = 'everyday'
