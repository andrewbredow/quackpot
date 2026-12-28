import type { ReactNode } from 'react'
import type { PlayerView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

type Props = {
  players: PlayerView[]
  hostId: string | null
  youId: string
  onTapYou: () => void
  /** Extra content under a player, like a Remove button. */
  children?: (player: PlayerView) => ReactNode
}

export function PlayerGrid({ players, hostId, youId, onTapYou, children }: Props) {
  return (
    <ul className="player-grid">
      {players.map((player) => (
        <li key={player.id} className={player.connected ? '' : 'away'}>
          {player.id === youId ? (
            <button type="button" className="your-duck" aria-label="Your look, tap to change it" onClick={onTapYou}>
              <Avatar player={player} size={72} />
            </button>
          ) : (
            <Avatar player={player} size={72} />
          )}
          <span className="player-name">{player.name}</span>
          {!player.connected && <span className="tag">Away</span>}
          {player.connected && player.id === hostId && <span className="tag">Host</span>}
          {children?.(player)}
        </li>
      ))}
    </ul>
  )
}
