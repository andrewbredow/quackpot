import { useEffect, useRef, useState } from 'react'
import { COUNTDOWN_MS } from '../../shared/config.ts'
import { nextFreeDuck } from '../../shared/ducks.ts'
import type { RoomView } from '../../shared/types.ts'
import { useSecondsLeft } from '../components/Countdown.tsx'
import { Duck } from '../components/Duck.tsx'
import { countingQuack } from '../sound.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

const SECONDS = COUNTDOWN_MS / 1000
const DIVE_AT = 0.4 // into each second
const SPLASH_AT = 0.75

/** Three, two, one: a duck dives every second. Your own goes last. */
export function GetReadyScreen({ room, endsAt }: GameScreenProps) {
  const secondsLeft = useSecondsLeft(endsAt) ?? SECONDS
  const number = Math.min(SECONDS, Math.max(1, secondsLeft)) // the next screen takes a moment to arrive
  // Someone who comes in halfway sees the rest of it.
  const [gone] = useState(() => (endsAt === null ? 0 : SECONDS - (endsAt - performance.now()) / 1000))
  const delay = (index: number, at: number) => ({ animationDelay: `${index + at - gone}s` })
  const ducks = threeDucks(room)

  const lastQuack = useRef(0)
  useEffect(() => {
    if (lastQuack.current !== number) countingQuack()
    lastQuack.current = number
  }, [number])

  return (
    <div className="get-ready">
      {room.isFinal ? (
        <>
          <h1>The Quackpot!</h1>
          <p>One last question. Bets at the ready.</p>
        </>
      ) : (
        <>
          <h1>
            Get your ducks
            <br />
            in a row!
          </h1>
          <p>Question 1 is next</p>
        </>
      )}
      <div key={number} className="big-number" role="timer">
        {number}
      </div>

      <div className="pond" aria-hidden="true">
        <Wave className="far" />
        <div className="divers">
          {ducks.map((duck, index) => (
            <div key={duck} className={secondsLeft < SECONDS - index ? 'diver gone' : 'diver'}>
              <span style={delay(index, DIVE_AT)}>
                <Duck index={duck} />
              </span>
            </div>
          ))}
        </div>
        <Wave className="near" />
        <div className="splashes">
          {ducks.map((duck, index) => (
            <svg key={duck} viewBox="0 0 120 60">
              <ellipse cx="60" cy="30" rx="30" ry="9" style={delay(index, SPLASH_AT)} />
              <ellipse cx="60" cy="30" rx="54" ry="17" style={delay(index, SPLASH_AT + 0.1)} />
              <circle cx="40" cy="22" r="5" style={delay(index, SPLASH_AT)} />
              <circle cx="61" cy="14" r="6" style={delay(index, SPLASH_AT)} />
              <circle cx="82" cy="22" r="4.5" style={delay(index, SPLASH_AT)} />
            </svg>
          ))}
        </div>
      </div>
    </div>
  )
}

function Wave({ className }: { className: string }) {
  return (
    <svg className={`wave ${className}`} viewBox="0 0 360 200" preserveAspectRatio="none">
      <path d="M0 12q30-16 60 0t60 0 60 0 60 0 60 0 60 0V200H0z" />
    </svg>
  )
}

/** Two others from the room and you. Spare ducks fill up a small room. */
function threeDucks(room: RoomView): number[] {
  const you = room.players.find((player) => player.id === room.youId)!
  const taken = room.players.map((player) => player.duck)
  const others = room.players.filter((player) => player !== you && player.connected).map((player) => player.duck)
  while (others.length < 2) others.push(nextFreeDuck(others.at(-1) ?? you.duck, [...taken, ...others]))
  return [...others.slice(0, 2), you.duck]
}
