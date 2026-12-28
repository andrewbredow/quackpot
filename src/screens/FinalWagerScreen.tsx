import { finalWagersFor } from '../../shared/config.ts'
import { describeBet } from '../../shared/standings.ts'
import { DIFFICULTIES } from '../../shared/types.ts'
import { FinalScores } from '../components/FinalScores.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import { DIFFICULTY_LABELS } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The final, part 2: the vote's result, and everyone's last wager. */
export function FinalWagerScreen({ room, you, send }: GameScreenProps) {
  const final = room.final!
  const votes = DIFFICULTIES.filter((difficulty) => final.voteCounts![difficulty] > 0)
    .map((difficulty) => `${DIFFICULTY_LABELS[difficulty]} ${final.voteCounts![difficulty]}`)
    .join(', ')

  return (
    <div className="content final">
      <div className="final-category">
        <p>{final.wasTie ? 'A tie! A duck picked at random.' : votes ? `The votes: ${votes}` : 'Nobody voted, so we picked'}</p>
        <h1>{DIFFICULTY_LABELS[final.difficulty!]} it is!</h1>
        <p>About {final.category}</p>
      </div>

      <FinalScores room={room} />

      <section className="panel final-wager">
        <h2>Your wager</h2>
        <p>Right adds it, wrong takes it away.</p>
        <div className="final-wagers" role="group" aria-label="Your wager">
          {finalWagersFor(room.settings.rounds).map((wager) => (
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
        <p className="final-outcome">{room.yourWager !== null && describeBet(you.score, room.yourWager)}</p>
      </section>
      <div className="final-waiting">{room.yourWager !== null && <WaitingFor players={room.players} showDucks={false} />}</div>
    </div>
  )
}
