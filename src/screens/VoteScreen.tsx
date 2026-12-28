import { VOTE_SECONDS } from '../../shared/config.ts'
import { Countdown, useSecondsLeft } from '../components/Countdown.tsx'
import { PotDuck } from '../components/Duck.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import { DIFFICULTY_LABELS } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The final, part 1: everyone votes on how hard the last question is. */
export function VoteScreen({ room, endsAt, send }: GameScreenProps) {
  const final = room.final!
  const secondsLeft = useSecondsLeft(endsAt)

  return (
    <>
      <Countdown secondsLeft={secondsLeft} total={VOTE_SECONDS} />
      <PotDuck />
      <div className="final-category">
        <p>One last question, about</p>
        <h1>{final.category}</h1>
      </div>

      <h2>How hard should it be?</h2>
      <div className="options" role="group" aria-label="Your vote">
        {final.choices.map((difficulty) => (
          <button
            key={difficulty}
            type="button"
            aria-pressed={final.yourVote === difficulty}
            onClick={() => send({ type: 'vote', difficulty })}
          >
            {DIFFICULTY_LABELS[difficulty]}
          </button>
        ))}
      </div>
      {final.yourVote && <WaitingFor players={room.players} />}
    </>
  )
}
