import { Avatar } from '../components/Avatar.tsx'
import { Heckle } from '../components/Heckle.tsx'
import type { GameScreenProps } from './RoomScreen.tsx'

/** A moment of suspense. The server hasn't told anyone the results yet. */
export function CalculatingScreen({ room, you }: GameScreenProps) {
  return (
    <div className="content calculating" role="status">
      <span className="waddle">
        <Avatar player={you} size={150} />
      </span>
      <Heckle line={room.heckle} />
    </div>
  )
}
