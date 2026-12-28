import type { ReactNode } from 'react'
import type { PlayerView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

type Props = {
  players: PlayerView[]
  hostId: string | null
  /** Extra content under a player, like a Remove button. */
  children?: (player: PlayerView) => ReactNode
}

export function PlayerGrid({ players, hostId, children }: Props) {
  return (
    <ul className="player-grid">
      {players.map((player) => (
        <li key={player.id} className={player.connected ? '' : 'away'}>
          <Avatar player={player} size={72} />
          <span className="player-name">{player.name}</span>
          {!player.connected && <span className="tag">Away</span>}
          {player.connected && player.id === hostId && <span className="tag">Host</span>}
          {children?.(player)}
        </li>
      ))}
    </ul>
  )
}
