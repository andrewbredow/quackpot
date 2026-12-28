import type { PlayerView, RoomView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'
import { Heckle } from './Heckle.tsx'
import { WaitingFor } from './WaitingFor.tsx'

/**
 * Your answer, and below it who we're waiting for. Once everyone is in, a
 * waddling duck takes that place for a moment of suspense. The server hasn't
 * told anyone the results then.
 */
export function LockedIn({ room, you }: { room: RoomView; you: PlayerView }) {
  return (
    <section className="panel locked-in">
      <h2>{room.yourAnswer ? 'Locked in!' : 'Time’s up!'}</h2>
      <p className="big-text">{room.yourAnswer || 'No answer'}</p>
      {!room.isFinal && room.yourAnswer && room.yourWager !== null && <p>Wager: {room.yourWager}</p>}
      {room.phase === 'calculating' ? (
        <div className="calculating" role="status">
          <Heckle line={room.heckle} />
          <span className="waddle">
            <Avatar player={you} size={56} />
          </span>
        </div>
      ) : (
        <WaitingFor players={room.players} />
      )}
    </section>
  )
}
