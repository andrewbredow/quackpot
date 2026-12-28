import { useState } from 'react'
import { isSoundOn, setSoundOn } from '../sound.ts'

type Props = { title: string; onLeave: () => void }

export function TopBar({ title, onLeave }: Props) {
  const [soundOn, setSound] = useState(isSoundOn)

  function toggleSound() {
    setSoundOn(!soundOn)
    setSound(!soundOn)
  }

  return (
    <header className="top-bar">
      <button type="button" className="icon-button" onClick={onLeave} aria-label="Leave the game">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <span className="top-bar-title">{title}</span>
      <button type="button" className="icon-button" onClick={toggleSound} aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9.5v5h3.5L12 18.5V5.5L7.5 9.5z" />
          {soundOn ? <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
        </svg>
      </button>
    </header>
  )
}
