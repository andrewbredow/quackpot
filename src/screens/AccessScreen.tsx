import { useState, type FormEvent } from 'react'
import { sendAccessCode } from '../api.ts'
import { PotDuck } from '../components/Duck.tsx'

/** Asks for the access code, if the server has one. The browser remembers it. */
export function AccessScreen({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    sendAccessCode(code).then(onDone, (problem: Error) => setError(problem.message))
  }

  return (
    <form className="screen" onSubmit={submit}>
      <div className="content">
        <h1 className="logo">Quackpot</h1>
        <PotDuck />
        <label className="field">
          <span className="field-label">Access code</span>
          <input value={code} onChange={(event) => setCode(event.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="off" />
        </label>
        {error && <p className="error">{error}</p>}
        <p className="hint">Ask whoever invited you. You only need it once.</p>
      </div>

      <div className="bottom">
        <button className="button" disabled={!code.trim()}>
          Go in
        </button>
      </div>
    </form>
  )
}
