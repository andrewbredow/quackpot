import { FINAL_WAGERS, FINAL_WAGER_SECONDS } from '../../shared/config.ts'
import { DIFFICULTIES } from '../../shared/types.ts'
import { Countdown, useSecondsLeft } from '../components/Countdown.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import { DIFFICULTY_LABELS, pointsLabel } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The final, part 2: the vote's result, and everyone's last wager. */
export function FinalWagerScreen({ room, you, endsAt, send }: GameScreenProps) {
  const final = room.final!
  const secondsLeft = useSecondsLeft(endsAt)
  const votes = DIFFICULTIES.filter((difficulty) => final.voteCounts![difficulty] > 0)
    .map((difficulty) => `${DIFFICULTY_LABELS[difficulty]} ${final.voteCounts![difficulty]}`)
    .join(', ')

  return (
    <>
      <Countdown secondsLeft={secondsLeft} total={FINAL_WAGER_SECONDS} />
      <div className="final-category">
        <p>{votes ? `The votes: ${votes}` : 'Nobody voted, so we picked'}</p>
        <h1>{DIFFICULTY_LABELS[final.difficulty!]} it is!</h1>
        <p>A question about {final.category}</p>
      </div>

      <section className="panel final-wager">
        <h2>Your wager</h2>
        <p>You have {pointsLabel(you.score)}. Right adds your wager, wrong takes it away.</p>
        <div className="final-wagers" role="group" aria-label="Your wager">
          {FINAL_WAGERS.map((wager) => (
            <button
              key={wager}
              type="button"
              className="wager"
              aria-pressed={room.yourWager === wager}
              onClick={() => send({ type: 'finalWager', wager })}
            >
              {wager}
            </button>
          ))}
        </div>
      </section>
      {room.yourWager !== null && <WaitingFor players={room.players} />}
    </>
  )
}
