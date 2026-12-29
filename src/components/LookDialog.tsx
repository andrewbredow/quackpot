import { useEffect, useRef, useState } from 'react'
import { DUCKS, nextFreeDuck } from '../../shared/ducks.ts'
import type { Look } from '../useRoom.ts'
import { Dialog } from './Dialog.tsx'
import { Duck } from './Duck.tsx'
import { PhotoButton } from './PhotoButton.tsx'

/** Someone stepping through the ducks sends only the one they stop at. */
const SETTLED_MS = 1500

type Props = {
  start: Look
  taken: number[] // ducks of the others, as far as we know
  note?: string
  onChange: (look: Look, isNewPhoto: boolean) => void
  onClose: () => void
}

/** Lets you step through the ducks nobody has, or use a photo. */
export function LookDialog({ start, taken, note, onChange, onClose }: Props) {
  const [look, setLook] = useState(start)
  const [error, setError] = useState<string | null>(null)
  const sentRef = useRef(look)
  const doneRef = useRef<HTMLButtonElement>(null)

  function send(newest: Look) {
    if (newest === sentRef.current) return
    const isNewPhoto = newest.photo !== sentRef.current.photo
    sentRef.current = newest
    onChange(newest, isNewPhoto)
  }
  useEffect(() => {
    const timer = setTimeout(() => send(look), SETTLED_MS)
    return () => clearTimeout(timer)
  }, [look])

  function choose(changes: Partial<Look>, sendNow = false) {
    const newest = { ...look, ...changes }
    setLook(newest)
    setError(null)
    if (sendNow) send(newest)
  }
  function nextDuck() {
    choose({ duck: nextFreeDuck(look.duck, taken) })
  }
  function close() {
    send(look)
    onClose()
  }

  return (
    <Dialog title="Your look" className="look" focusRef={doneRef} onCancel={close}>
      <div className="look-preview">
        <span className="avatar" style={{ width: 144, height: 144 }}>
          {look.photo ? <img src={look.photo} alt="Your photo" /> : <Duck index={look.duck} />}
        </span>
        <span className="visually-hidden" role="status">
          {look.photo ? 'Your photo' : `${DUCKS[look.duck].name} duck`}
        </span>
      </div>
      {note && !look.photo && <p className="look-note">{note}</p>}
      {error && <p className="error">{error}</p>}
      {look.photo ? (
        <button type="button" className="button teal small" onClick={() => choose({ photo: null })}>
          Back to a duck
        </button>
      ) : (
        <button type="button" className="button teal small" onClick={nextDuck}>
          Next duck
        </button>
      )}
      {/* Sent right away: opening the camera can put the page to sleep. */}
      <PhotoButton label={look.photo ? 'Change photo' : 'Use a photo'} onPhoto={(photo) => choose({ photo }, true)} onError={setError} />
      <button type="button" className="button small" onClick={close} ref={doneRef}>
        Done
      </button>
    </Dialog>
  )
}
