import { useState, type ChangeEvent, type FormEvent } from 'react'
import { MAX_NAME_LENGTH } from '../../shared/config.ts'
import { Duck } from '../components/Duck.tsx'
import { shrinkPhoto } from '../photo.ts'
import { load, save } from '../storage.ts'

type Props = {
  code: string | null // null when starting a new room
  onReady: () => Promise<void>
  onBack: () => void
}

/** Asks for a name, and a photo if they like, before going into a room. */
export function ProfileScreen({ code, onReady, onBack }: Props) {
  const [name, setName] = useState(load('name') ?? '')
  const [photo, setPhoto] = useState(load('photo'))
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so choosing the same photo again works
    if (!file) return
    try {
      setPhoto(await shrinkPhoto(file))
      setError(null)
    } catch {
      setError('That photo could not be opened. Please try another one.')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    save('name', name.trim())
    save('photo', photo)
    setIsBusy(true)
    try {
      await onReady()
    } catch (problem) {
      setError((problem as Error).message)
      setIsBusy(false)
    }
  }

  return (
    <form className="screen" onSubmit={submit}>
      <div className="content">
        <button type="button" className="link-button" onClick={onBack}>
          Back
        </button>
        <h1>{code ? `Joining room ${code}` : 'Start a game'}</h1>

        <label className="field">
          <span className="field-label">Your name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="given-name"
            enterKeyHint="go"
          />
        </label>

        <div className="panel photo-picker">
          <span className="avatar" style={{ width: 96, height: 96 }}>
            {photo ? <img src={photo} alt="Your photo" /> : <Duck index={0} />}
          </span>
          <div>
            <p>{photo ? 'Looking good!' : 'You’ll get your own duck. Or show your face:'}</p>
            <label className="button secondary small">
              {photo ? 'Change photo' : 'Use a photo'}
              <input type="file" accept="image/*" onChange={choosePhoto} className="visually-hidden" />
            </label>
            {photo && (
              <button type="button" className="link-button" onClick={() => setPhoto(null)}>
                Be a duck instead
              </button>
            )}
          </div>
        </div>

        {error && <p className="error">{error}</p>}
      </div>

      <div className="bottom">
        <button className="button" disabled={!name.trim() || isBusy} onMouseDown={(event) => event.preventDefault()}>
          {code ? 'Join the game' : 'Create the room'}
        </button>
      </div>
    </form>
  )
}
