import type { PlayerView, RoomView } from '../../shared/types.ts'
import { AnswerRows } from './AnswerRows.tsx'
import { Avatar } from './Avatar.tsx'
import { Heckle } from './Heckle.tsx'

const MOST_THINKERS = 6

/**
 * Everyone's answers, for players who have given theirs. The box always fills
 * the space below the question: the list scrolls, the rest stays in place.
 */
export function LockedIn({ room, you }: { room: RoomView; you: PlayerView }) {
  return (
    <section className="panel locked-in">
      <header>
        <h2>{room.yourAnswer ? 'Locked in!' : 'Time’s up!'}</h2>
        {room.yourAnswer && <span>You bet {room.yourWager ?? 0}</span>}
      </header>
      <AnswerRows room={room} />
      {room.phase === 'calculating' ? <Calculating room={room} you={you} /> : <StillThinking players={room.players} />}
    </section>
  )
}

function StillThinking({ players }: { players: PlayerView[] }) {
  const thinking = players.filter((player) => player.connected && !player.isReady)
  const hidden = thinking.length - MOST_THINKERS
  return (
    <footer>
      <p>Still thinking</p>
      <span className="thinkers">
        {thinking.slice(0, MOST_THINKERS).map((player) => (
          <Avatar key={player.id} player={player} size={34} />
        ))}
        {hidden > 0 && <span>+{hidden}</span>}
      </span>
      <span className="visually-hidden">{thinking.map((player) => player.name).join(', ')}</span>
    </footer>
  )
}

/** A moment of suspense. The server hasn't told anyone the results yet. */
function Calculating({ room, you }: { room: RoomView; you: PlayerView }) {
  return (
    <footer className="calculating" role="status">
      <span className="waddle">
        <Avatar player={you} size={44} />
      </span>
      <Heckle line={room.heckle} />
    </footer>
  )
}
