import { useState, type FormEvent } from 'react'
import { MAX_NAME_LENGTH } from '../../shared/config.ts'
import { GAMES, type GameId } from '../../shared/games.ts'
import { Duck } from '../components/Duck.tsx'
import { LookDialog } from '../components/LookDialog.tsx'
import { load, loadDuck, save } from '../storage.ts'

type Props = {
  code: string | null // null when starting a new room
  game: GameId | null // only for a new room
  onReady: () => Promise<void>
  onBack: () => void
}

/** Asks for a name, and a look if they like, before going into a room. */
export function ProfileScreen({ code, game, onReady, onBack }: Props) {
  const [name, setName] = useState(load('name') ?? '')
  const [photo, setPhoto] = useState(load('photo'))
  const [duck, setDuck] = useState(loadDuck) // null: never chose one
  const [isChangingLook, setIsChangingLook] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    save('name', name.trim())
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
        <h1>{code ? `Joining room ${code}` : GAMES[game ?? 'trivia'].name}</h1>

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
            {photo ? <img src={photo} alt="Your photo" /> : <Duck index={duck ?? 0} />}
          </span>
          <div>
            <p>{photo ? 'Looking good!' : duck === null ? 'You’ll get a duck of your own, or pick one:' : 'This is your duck.'}</p>
            <button type="button" className="button secondary small" onClick={() => setIsChangingLook(true)}>
              Change your look
            </button>
          </div>
        </div>

        {error && <p className="error">{error}</p>}
      </div>

      <div className="bottom">
        <button className="button" disabled={!name.trim() || isBusy} onMouseDown={(event) => event.preventDefault()}>
          {code ? 'Join the game' : 'Create the room'}
        </button>
      </div>

      {isChangingLook && (
        <LookDialog
          start={{ duck: duck ?? 0, photo }}
          taken={[]}
          note={code ? 'If someone already has this duck, you’ll get another one.' : undefined}
          onChange={(look) => {
            setDuck(look.duck)
            setPhoto(look.photo)
            save('duck', String(look.duck))
            save('photo', look.photo)
          }}
          onClose={() => setIsChangingLook(false)}
        />
      )}
    </form>
  )
}
