import { VoteFaces } from '../components/VoteFaces.tsx'
import { FinalScores } from '../components/FinalScores.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import type { Difficulty } from '../../shared/types.ts'
import { DIFFICULTY_LABELS } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The final, part 1: everyone votes on how hard the last question is. */
export function VoteScreen({ room, send }: GameScreenProps) {
  const final = room.final!
  const yourVote = final.votes[room.youId]
  // In the order they voted.
  const votersFor = (difficulty: Difficulty) =>
    Object.keys(final.votes)
      .filter((id) => final.votes[id] === difficulty)
      .flatMap((id) => room.players.find((player) => player.id === id) ?? [])

  return (
    <div className="content final">
      <div className="final-category">
        <p>One last question, about</p>
        <h1>{final.category}</h1>
      </div>

      <FinalScores room={room} />

      <h2>How hard should it be?</h2>
      <div className="options" role="group" aria-label="Your vote">
        {final.choices.map((difficulty) => (
          <button
            key={difficulty}
            type="button"
            className="vote-option"
            aria-pressed={yourVote === difficulty}
            onClick={() => send({ type: 'vote', difficulty })}
          >
            {DIFFICULTY_LABELS[difficulty]}
            <VoteFaces players={votersFor(difficulty)} />
          </button>
        ))}
      </div>
      <div className="final-waiting">{yourVote && <WaitingFor players={room.players} showDucks={false} />}</div>
    </div>
  )
}
