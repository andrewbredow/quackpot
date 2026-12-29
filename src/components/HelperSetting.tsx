import { useRef, useState } from 'react'
import { helpers } from '../../data/humor.json'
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
          <p>Once per game each: a look at someone’s answer, and a hint. Only you and that player can see it.</p>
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
export function YourHelpers() {
  return (
    <p className="your-helpers">
      <Emoji>{peek.emoji}</Emoji> {peek.name} and <Emoji>{crumbs.emoji}</Emoji> {crumbs.name} are yours, once each per game.
    </p>
  )
}
