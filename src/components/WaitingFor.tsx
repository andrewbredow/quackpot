import type { PlayerView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

/** Who still has to answer, vote or wager. */
export function WaitingFor({ players, showDucks = true }: { players: PlayerView[]; showDucks?: boolean }) {
  const here = players.filter((player) => player.connected)
  const waiting = here.filter((player) => !player.isReady)
  if (waiting.length === 0) return null
  return (
    <div className="waiting-for">
      <p>
        {waiting.length <= 3
          ? `Waiting for ${waiting.map((player) => player.name).join(', ')}`
          : `Waiting for ${waiting.length} of ${here.length} players`}
      </p>
      {showDucks && (
        <div className="avatar-row">
          {waiting.map((player) => (
            <Avatar key={player.id} player={player} size={44} />
          ))}
        </div>
      )}
    </div>
  )
}
