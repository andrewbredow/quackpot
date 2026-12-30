import { useEffect, useState, type FormEvent } from 'react'
import { BUILD } from '../../shared/build.ts'
import { GAME_IDS, GAMES, type GameId } from '../../shared/games.ts'
import type { OpenRoom } from '../../shared/types.ts'
import { getOpenRooms } from '../api.ts'
import { ScreenInfo } from '../components/ScreenInfo.tsx'
import { PotDuck } from '../components/Duck.tsx'
import { Egg } from '../components/Egg.tsx'
import { HomeScreenTip } from '../components/HomeScreenTip.tsx'

type Props = { hasRatings: boolean; message?: string; onStart: (game: GameId) => void; onJoin: (code: string) => void }

const REFRESH_MS = 10_000

export function HomeScreen({ hasRatings, message, onStart, onJoin }: Props) {
  const [code, setCode] = useState('')
  const [openRooms, setOpenRooms] = useState<OpenRoom[]>([])

  useEffect(() => {
    // If this fails the list just stays as it was; joining by code still works.
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      // The same list again is no reason to draw anything.
      const show = (rooms: OpenRoom[]) => setOpenRooms((shown) => (JSON.stringify(rooms) === JSON.stringify(shown) ? shown : rooms))
      getOpenRooms().then(show, () => {})
    }
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  function join(event: FormEvent) {
    event.preventDefault()
    if (code.length === 4) onJoin(code)
  }

  return (
    <main className="screen home">
      <div className="content">
        <h1 className="logo">Quackpot</h1>
        <PotDuck />
        {message && <p className="error">{message}</p>}

        <section className="game-menu">
          <h2>Start a game</h2>
          {GAME_IDS.map((game) => (
            <button key={game} type="button" className="game-card" aria-label={GAMES[game].name} onClick={() => onStart(game)}>
              {game === 'trivia' ? <PotDuck duck={0} /> : <Egg letter="Q" />}
              <span>
                <strong>{GAMES[game].name}</strong>
                {GAMES[game].tagline}
              </span>
            </button>
          ))}
        </section>

        <form className="panel join-form" onSubmit={join}>
          <label htmlFor="code">Got a room code?</label>
          <div className="join-row">
            <input
              id="code"
              className="code-input"
              value={code}
              onChange={(event) =>
                setCode(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, '')
                    .slice(0, 4),
                )
              }
              placeholder="ABCD"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
            <button className="button small" disabled={code.length !== 4}>
              Join
            </button>
          </div>
        </form>

        {openRooms.length > 0 && (
          <section>
            <h2>Open rooms</h2>
            <ul className="room-list">
              {openRooms.map((room) => (
                <li key={room.code}>
                  <button type="button" className="card room-row" onClick={() => onJoin(room.code)}>
                    <span>
                      <strong>{room.hostName}’s room</strong>
                      <small>
                        {GAMES[room.game].name},{' '}
                        {room.playerCount === 1 ? '1 player' : `${room.playerCount} players`}
                        {room.isPlaying && ', playing now'}
                      </small>
                    </span>
                    <span className="room-row-code">{room.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <HomeScreenTip canExplain />

        <ScreenInfo />
        <footer className="credit">
          Trivia questions from{' '}
          <a href="https://opentdb.com" target="_blank" rel="noreferrer">
            Open Trivia DB
          </a>
          , licensed{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          , and{' '}
          <a href="https://the-trivia-api.com" target="_blank" rel="noreferrer">
            The Trivia API
          </a>
          , licensed{' '}
          <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC 4.0
          </a>
          . We corrected some questions and left some out.{hasRatings && ' Difficulty ratings added by us, under the same licenses.'}
        </footer>
        <p className="build">{BUILD}</p>
      </div>
    </main>
  )
}
