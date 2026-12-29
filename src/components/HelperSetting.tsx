import { useRef, useState } from 'react'
import { helpers } from '../../data/humor.json'
import { helpersFor } from '../../shared/config.ts'
import type { Action, RoomView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'
import { Switch } from './Choice.tsx'
import { Dialog } from './Dialog.tsx'
import { Emoji } from './Emoji.tsx'

const { peek, crumbs } = helpers

/** The host picks who gets the helpers. Only they and those players know. */
export function HelperSetting({ room, send }: { room: RoomView; send: (action: Action) => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const doneRef = useRef<HTMLButtonElement>(null)
  const chosen = room.helperIds ?? []
  const count = helpersFor(room.settings.rounds)

  return (
    <div className="helper-setting">
      <span>
        <strong>Helpers</strong>
        <small>
          {peek.name} and {crumbs.name}
        </small>
      </span>
      <button type="button" className="button secondary small" onClick={() => setIsOpen(true)}>
        {chosen.length === 0 ? 'Nobody' : chosen.length === 1 ? '1 player' : `${chosen.length} players`}
      </button>

      {isOpen && (
        <Dialog title="Who gets helpers?" focusRef={doneRef} onCancel={() => setIsOpen(false)}>
          <p>
            {count === 1 ? 'One look at someone’s answer and one hint' : `${count} looks at someone’s answer and ${count} hints`} per game, one for every five questions. Only you and that player
            can see it.
          </p>
          <div className="helper-list">
            {room.players.map((player) => (
              <Switch
                key={player.id}
                label={
                  <>
                    <Avatar player={player} size={40} />
                    {player.name}
                  </>
                }
                isOn={chosen.includes(player.id)}
                onChange={(isOn) => send({ type: 'helpers', playerId: player.id, isOn })}
              />
            ))}
          </div>
          <button type="button" className="button small" onClick={() => setIsOpen(false)} ref={doneRef}>
            Done
          </button>
        </Dialog>
      )}
    </div>
  )
}

/** In the lobby, for a player who has them. */
export function YourHelpers({ room }: { room: RoomView }) {
  const count = helpersFor(room.settings.rounds)
  return (
    <p className="your-helpers">
      Yours this game: {count} × <Emoji>{peek.emoji}</Emoji> {peek.name} and {count} × <Emoji>{crumbs.emoji}</Emoji> {crumbs.name}.
    </p>
  )
}
