import { useEffect, useState } from 'react'
import type { GameId } from '../shared/games.ts'
import type { AppInfo } from '../shared/types.ts'
import { createRoom, getInfo } from './api.ts'
import { AccessScreen } from './screens/AccessScreen.tsx'
import { HomeScreen } from './screens/HomeScreen.tsx'
import { MessageScreen } from './screens/MessageScreen.tsx'
import { ProfileScreen } from './screens/ProfileScreen.tsx'
import { RoomScreen } from './screens/RoomScreen.tsx'
import { noteServerBuild, setSafeToRefresh, watchForNewBuild } from './refresh.ts'
import { unlockSound } from './sound.ts'
import { load, save } from './storage.ts'

/** Where the player is. "profile" asks for a name before joining or starting. */
type Place =
  | { at: 'home'; message?: string }
  | { at: 'profile'; code: string } // to join a room
  | { at: 'profile'; code: null; game: GameId } // to start one
  | { at: 'room'; code: string }

function placeFromAddress(): Place {
  const code = location.pathname.match(/^\/join\/([a-z]{4})\/?$/i)?.[1].toUpperCase()
  if (!code) return { at: 'home' }
  // After a reload, go straight back into the game.
  const wasInThisRoom = load('room') === code && load('name')
  return wasInThisRoom ? { at: 'room', code } : { at: 'profile', code }
}

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [place, setPlace] = useState<Place>(placeFromAddress)

  function loadInfo() {
    setError(null)
    getInfo().then(setInfo, (problem: Error) => setError(problem.message))
  }
  useEffect(loadInfo, [])

  useEffect(() => noteServerBuild(info?.build), [info])
  useEffect(() => watchForNewBuild(() => getInfo().then((info) => noteServerBuild(info.build), () => {})), [])
  // Inside a room it depends on what is going on there.
  useEffect(() => {
    if (place.at !== 'room') setSafeToRefresh(place.at === 'home')
  }, [place])

  useEffect(() => {
    // The browser's back button.
    const onBack = () => setPlace(placeFromAddress())
    window.addEventListener('popstate', onBack)
    // After a reload there is no join tap, so let any tap allow sound.
    window.addEventListener('pointerdown', unlockSound)
    return () => {
      window.removeEventListener('popstate', onBack)
      window.removeEventListener('pointerdown', unlockSound)
    }
  }, [])

  function goHome(message?: string) {
    history.pushState(null, '', '/')
    setPlace({ at: 'home', message })
  }

  async function enterRoom(room: { code: string } | { code: null; game: GameId }) {
    unlockSound()
    const { code: roomCode } = room.code === null ? await createRoom(room.game) : room
    save('room', roomCode)
    if (location.pathname !== `/join/${roomCode}`) history.pushState(null, '', `/join/${roomCode}`)
    setPlace({ at: 'room', code: roomCode })
  }

  if (error) return <MessageScreen text={error} button="Try again" onButton={loadInfo} />
  if (!info) return <MessageScreen text="Waking the ducks…" />
  if (info.needsAccessCode) return <AccessScreen onDone={loadInfo} />

  if (place.at === 'room') {
    return <RoomScreen key={place.code} code={place.code} info={info} onExit={goHome} />
  }
  if (place.at === 'profile') {
    return <ProfileScreen code={place.code} game={place.code === null ? place.game : null} onReady={() => enterRoom(place)} onBack={() => goHome()} />
  }
  return (
    <HomeScreen
      hasRatings={info.hasRatings}
      message={place.message}
      onStart={(game) => setPlace({ at: 'profile', code: null, game })}
      onJoin={(code) => setPlace({ at: 'profile', code })}
    />
  )
}
