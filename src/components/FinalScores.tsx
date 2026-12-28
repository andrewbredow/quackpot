import { useLayoutEffect, useRef } from 'react'
import { describeStandings, inRankOrder } from '../../shared/standings.ts'
import type { RoomView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

/**
 * Everyone's score, to vote and bet with. It gives way when space is tight: then
 * the list scrolls inside its panel, and starts where you are.
 */
export function FinalScores({ room }: { room: RoomView }) {
  const listRef = useRef<HTMLOListElement>(null)

  useLayoutEffect(() => {
    const list = listRef.current!
    const you = list.querySelector<HTMLElement>('.you')!
    list.scrollTop = you.offsetTop - (list.clientHeight - you.offsetHeight) / 2
  }, [])

  return (
    <section className="panel final-scores" aria-label="Scores">
      <p>{describeStandings(room.players, room.youId)}</p>
      <ol ref={listRef}>
        {inRankOrder(room.players).map((player) => (
          <li key={player.id} className={player.id === room.youId ? 'you' : ''}>
            <Avatar player={player} size={26} />
            <span className="final-name">{player.name}</span>
            <strong>{player.score}</strong>
          </li>
        ))}
      </ol>
    </section>
  )
}
