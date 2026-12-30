import { useEffect, useRef, useState } from 'react'
import type { Phase, RoomView } from '../../shared/types.ts'

const SHOW_TO_OTHERS_MS = 8000

/** What the new host can do from here. */
const NEXT_STEP: Record<Phase, string> = {
  lobby: 'Pick the game options and start when everyone is here.',
  countdown: 'The game goes on by itself.',
  question: 'After this question you decide when to go on.',
  calculating: 'After the results you decide when to go on.',
  reveal: 'Tap the button below when everyone is ready to go on.',
  finalIntro: 'The game goes on by itself. After the last question it’s your turn.',
  vote: 'The game goes on by itself. After the last question it’s your turn.',
  finalWager: 'The game goes on by itself. After the last question it’s your turn.',
  letter: 'The game goes on by itself. After this round you go through the answers.',
  writing: 'After this round you decide when to go on.',
  review: 'Tap the button below for the next category. You have the last word on answers.',
  scores: 'Tap the button below when everyone is ready to go on.',
  awards: 'You can start another game with the button below.',
}

/** Tells everyone when the host has changed, and the new host what to do. */
export function HostNotice({ room }: { room: RoomView }) {
  const previousHostId = useRef(room.hostId)
  const [isShown, setIsShown] = useState(false)
  const isYou = room.hostId === room.youId

  useEffect(() => {
    const hasChanged = previousHostId.current !== null && previousHostId.current !== room.hostId
    previousHostId.current = room.hostId
    if (hasChanged) setIsShown(true)
  }, [room.hostId])

  useEffect(() => {
    if (!isShown || isYou) return
    const timer = setTimeout(() => setIsShown(false), SHOW_TO_OTHERS_MS)
    return () => clearTimeout(timer)
  }, [isShown, room.hostId])

  const host = room.players.find((player) => player.id === room.hostId)
  if (!isShown || !host) return null
  return (
    <div className="host-notice" role="status">
      <p>
        <strong>{isYou ? 'You’re the host now' : `${host.name} is the host now`}</strong>
        {isYou && <span>{NEXT_STEP[room.phase]}</span>}
      </p>
      <button type="button" onClick={() => setIsShown(false)}>
        OK
      </button>
    </div>
  )
}
