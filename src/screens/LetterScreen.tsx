import { useEffect, useState } from 'react'
import { letter as texts } from '../../data/word-humor.json'
import { LETTER_MS, LETTER_SHOWS_MS } from '../../shared/config.ts'
import { Avatar } from '../components/Avatar.tsx'
import { Egg, HatchedEgg } from '../components/Egg.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { countingQuack, quack } from '../sound.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** Your duck lays the letter of the round, and it hatches. Then the time starts by itself. */
export function LetterScreen({ room, you, endsAt }: GameScreenProps) {
  const { letter, line } = room.words!
  // The same on every phone, and another one for most letters.
  const waiting = texts.laying[letter.charCodeAt(0) % texts.laying.length]
  // How long until it's there, also for someone who comes in halfway.
  const timeToGo = () => (endsAt === null ? 0 : endsAt - (LETTER_MS - LETTER_SHOWS_MS) - performance.now())
  const [isLaid, setIsLaid] = useState(() => timeToGo() <= 0)

  useEffect(() => {
    if (isLaid) return
    countingQuack()
    const timer = setTimeout(() => {
      setIsLaid(true)
      quack()
    }, timeToGo())
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="content letter-screen">
      <h1>{isLaid ? 'Your letter is' : 'Here it comes…'}</h1>
      <div className={isLaid ? 'laying laid' : 'laying'}>
        <span className="laying-duck">
          <Avatar player={you} size={130} />
        </span>
        {isLaid ? <HatchedEgg letter={letter} /> : <Egg />}
      </div>
      <div className="letter-line" role="status">
        {isLaid ? (
          <>
            <span className="visually-hidden">{letter}. </span>
            <Heckle line={line} />
          </>
        ) : (
          <p className="heckle">{waiting}</p>
        )}
      </div>
    </div>
  )
}
