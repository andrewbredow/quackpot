import type { PlayerView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

const MOST_FACES = 7 // this many fit next to "Medium" on a small phone

/** Who voted for this, as a row of tiny overlapping ducks. */
export function VoteFaces({ players }: { players: PlayerView[] }) {
  if (players.length === 0) return null
  const hidden = players.length - MOST_FACES
  // Newest first, so that a new vote always shows.
  const shown = [...players].reverse().slice(0, MOST_FACES)
  return (
    <span className="vote-faces" aria-hidden="true">
      {hidden > 0 && <span className="vote-more">+{hidden}</span>}
      {shown.map((player) => (
        <Avatar key={player.id} player={player} size={34} />
      ))}
    </span>
  )
}
