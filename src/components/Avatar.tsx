import { createContext, useContext } from 'react'
import type { PlayerView } from '../../shared/types.ts'
import { Duck } from './Duck.tsx'

/**
 * Everyone's photos, by player id. A context saves handing them down through
 * every screen just to reach the avatars.
 */
export const PhotosContext = createContext<Record<string, string>>({})

type Props = { player: Pick<PlayerView, 'id' | 'duck' | 'hasPhoto'>; size: number }

export function Avatar({ player, size }: Props) {
  const photo = useContext(PhotosContext)[player.id]
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {player.hasPhoto && photo ? <img src={photo} alt="" /> : <Duck index={player.duck} />}
    </span>
  )
}
