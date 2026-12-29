import { useRef, useState } from 'react'
import { helpers } from '../../data/humor.json'
import type { Action, Helper, RoomView } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'
import { useSecondsLeft } from './Countdown.tsx'
import { Dialog } from './Dialog.tsx'
import { Emoji } from './Emoji.tsx'
import { Heckle } from './Heckle.tsx'

type Props = { room: RoomView; endsAt: number | null; send: (action: Action) => void }

/** What the helpers told you, for as long as the question is on. */
export function Clues({ room }: { room: RoomView }) {
  const { yourPeek, yourCrumbs } = room
  if (!yourPeek && !yourCrumbs?.hint) return null // in multiple choice the crumbs show in the options
  return (
    <div className="clues">
      {yourPeek && (
        <p className="clue">
          <Emoji>{helpers.peek.emoji}</Emoji> {yourPeek.name}: <strong>{yourPeek.answer}</strong>
        </p>
      )}
      {yourCrumbs?.hint && (
        <p className="clue">
          <Emoji>{helpers.crumbs.emoji}</Emoji> <HintText hint={yourCrumbs.hint} />
        </p>
      )}
    </div>
  )
}

function HintText({ hint: { start, isLastName } }: { hint: NonNullable<NonNullable<RoomView['yourCrumbs']>['hint']> }) {
  const { crumbs } = helpers
  if (start === null) return crumbs.oneCharacter
  return (
    <>
      {isLastName ? crumbs.lastNameStart : crumbs.start} <strong>{start}</strong>
    </>
  )
}

/** A button for each helper you still have. Both open a window first, because there is no way back. */
export function HelperButtons({ room, endsAt, send }: Props) {
  const [open, setOpen] = useState<Helper | null>(null)
  // One of each per question. After that the clue is on screen.
  const left = (helper: Helper) => room.yourHelpers?.filter((other) => other === helper).length ?? 0
  const close = () => setOpen(null)
  // Keep the keyboard open, like the main button does.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault()

  return (
    <>
      {left('peek') > 0 && !room.yourPeek && (
        <button
          type="button"
          className={room.peekIds.length === 0 ? 'helper-button waiting-duck' : 'helper-button'}
          aria-label={`${helpers.peek.name}, ${left('peek')} left`}
          onMouseDown={keepFocus}
          onClick={() => setOpen('peek')}
        >
          <Emoji>{helpers.peek.emoji}</Emoji>
          <span className="helper-count">{left('peek')}</span>
        </button>
      )}
      {left('crumbs') > 0 && !room.yourCrumbs && !room.question!.isTrueFalse && (
        <button type="button" className="helper-button" aria-label={`${helpers.crumbs.name}, ${left('crumbs')} left`} onMouseDown={keepFocus} onClick={() => setOpen('crumbs')}>
          <Emoji>{helpers.crumbs.emoji}</Emoji>
          <span className="helper-count">{left('crumbs')}</span>
        </button>
      )}
      {open === 'peek' && <PeekDialog room={room} endsAt={endsAt} send={send} onClose={close} />}
      {open === 'crumbs' && <CrumbsDialog room={room} endsAt={endsAt} send={send} onClose={close} />}
    </>
  )
}

function PeekDialog({ room, endsAt, send, onClose }: Props & { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const { peek } = helpers
  const { yourPeek } = room
  return (
    <Dialog title={`${peek.emoji} ${peek.name}`} aside={<TimeLeft endsAt={endsAt} />} focusRef={closeRef} onCancel={onClose}>
      {yourPeek ? (
        <>
          <p className="helper-result">
            {yourPeek.name}: {yourPeek.answer}
          </p>
          <Heckle line={yourPeek.line} />
        </>
      ) : (
        <>
          <p>{room.peekIds.length === 0 ? peek.waiting : `${peek.ask} ${peek.note}`}</p>
          {room.peekIds.length > 0 && (
            <div className="helper-list">
              {room.peekIds.map((id) => {
                const player = room.players.find((candidate) => candidate.id === id)!
                return (
                  <button key={id} type="button" onClick={() => send({ type: 'peek', playerId: id })}>
                    <Avatar player={player} size={40} />
                    {player.name}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
      <button type="button" className={yourPeek ? 'button small' : 'button secondary small'} onClick={onClose} ref={closeRef}>
        {yourPeek ? 'Got it' : 'Not now'}
      </button>
    </Dialog>
  )
}

function CrumbsDialog({ room, endsAt, send, onClose }: Props & { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const { crumbs } = helpers
  const { yourCrumbs, question } = room
  return (
    <Dialog title={`${crumbs.emoji} ${crumbs.name}`} aside={<TimeLeft endsAt={endsAt} />} focusRef={closeRef} onCancel={onClose}>
      {yourCrumbs ? (
        <>
          <p className="helper-result">{yourCrumbs.hint ? <HintText hint={yourCrumbs.hint} /> : question!.options!.join(' or ')}</p>
          <Heckle line={yourCrumbs.line} />
        </>
      ) : (
        <>
          <p>
            {question!.options ? crumbs.askChoice : crumbs.askFreeform}
          </p>
          <button type="button" className="button small" onClick={() => send({ type: 'crumbs' })}>
            {crumbs.button}
          </button>
        </>
      )}
      <button type="button" className={yourCrumbs ? 'button small' : 'button secondary small'} onClick={onClose} ref={closeRef}>
        {yourCrumbs ? 'Got it' : 'Not now'}
      </button>
    </Dialog>
  )
}

/** The window covers the timer, and time goes on. */
function TimeLeft({ endsAt }: { endsAt: number | null }) {
  const secondsLeft = useSecondsLeft(endsAt)
  return secondsLeft === null ? null : <span className="dialog-time">{secondsLeft}</span>
}
