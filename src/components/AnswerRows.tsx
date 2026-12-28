import type { AnswerRow, PlayerView, RoomView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

const MOST_DUCKS = 4

/** What everyone answered: yours first, new ones at the bottom so that nothing moves. */
export function AnswerRows({ room }: { room: RoomView }) {
  const rows = room.answers ?? []
  const isYours = (row: AnswerRow) => row.playerIds.includes(room.youId)
  const inOrder = [...rows.filter(isYours), ...rows.filter((row) => !isYours(row))]

  return (
    <ul className="answers">
      {inOrder.map((row) => (
        <li key={row.id} className={isYours(row) ? 'answer-row yours' : 'answer-row'}>
          <AnswerRowContent row={row} room={room} />
        </li>
      ))}
    </ul>
  )
}

function AnswerRowContent({ row, room }: { row: AnswerRow; room: RoomView }) {
  const players = row.playerIds.flatMap((id) => room.players.find((player) => player.id === id) ?? [])
  const hidden = players.length - MOST_DUCKS
  return (
    <>
      <span className="answer-line">
        <span className="answer-words">{row.text}</span>
        <span className="answer-ducks" aria-hidden="true">
          {players.slice(0, MOST_DUCKS).map((player) => (
            <Avatar key={player.id} player={player} size={30} />
          ))}
          {hidden > 0 && <span>+{hidden}</span>}
        </span>
      </span>
      <span className="answer-names">{listNames(players, room.youId)}</span>
    </>
  )
}

/** "You, Nana and Priya", or "You, Nana and 5 more". */
function listNames(players: PlayerView[], youId: string): string {
  const names = players.filter((player) => player.id !== youId).map((player) => player.name)
  if (names.length < players.length) names.unshift('You')
  if (names.length === 1) return names[0]
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}
