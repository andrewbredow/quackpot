// The scores before the final, so that everyone can vote and bet with them in mind.

import type { PlayerView } from './types.ts'

type Scored = Pick<PlayerView, 'id' | 'name' | 'score'>

const points = (count: number) => (count === 1 ? '1 point' : `${count} points`)

/** Highest first. Players with the same score stay in the order they joined. */
export function inRankOrder<Player extends Scored>(players: Player[]): Player[] {
  return [...players].sort((a, b) => b.score - a.score)
}

/** One line about where you stand, like "Nana leads. You're 6 points behind." */
export function describeStandings(players: Scored[], youId: string): string {
  const you = players.find((player) => player.id === youId)!
  const others = inRankOrder(players.filter((player) => player !== you))
  if (others.length === 0) return `You have ${points(you.score)}.`

  const best = Math.max(you.score, others[0].score)
  const leaders = others.filter((player) => player.score === best)
  if (you.score === best) {
    if (leaders.length === 0) return `You lead by ${points(best - others[0].score)}.`
    if (leaders.length === others.length) return `${players.length === 2 ? 'You both have' : 'Everyone has'} ${points(best)}.`
    return leaders.length === 1 ? `You and ${leaders[0].name} share the lead.` : `You share the lead with ${leaders.length} others.`
  }
  const behind = `You’re ${points(best - you.score)} behind.`
  if (leaders.length === 1) return `${leaders[0].name} leads. ${behind}`
  if (leaders.length === 2) return `${leaders[0].name} and ${leaders[1].name} lead. ${behind}`
  return `${leaders.length} players lead. ${behind}`
}

/** What a bet on the final can lead to. Scores never drop below zero. */
export function describeBet(score: number, wager: number): string {
  if (wager === 0) return `You’d end on ${score}.`
  return `You’d end on ${score + wager} or ${Math.max(0, score - wager)}.`
}
