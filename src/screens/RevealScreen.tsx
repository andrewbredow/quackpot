import { useEffect, useState } from 'react'
import { NORMAL_ROUNDS } from '../../shared/config.ts'
import type { PlayerView, ResultView } from '../../shared/types.ts'
import { Avatar } from '../components/Avatar.tsx'
import type { StreakBadge } from '../../shared/humor.ts'
import { Emoji } from '../components/Emoji.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { pointsLabel } from '../labels.ts'
import { quack } from '../sound.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

export function RevealScreen({ room, isHost, send }: GameScreenProps) {
  const results = room.results!
  const [isSkipping, setIsSkipping] = useState(false)
  const yours = results.find((result) => result.playerId === room.youId)
  const host = room.players.find((player) => player.id === room.hostId)
  const isWrong = yours !== undefined && !yours.correct
  const byScore = [...room.players].sort((a, b) => b.score - a.score)

  useEffect(() => {
    if (isWrong) quack()
  }, [isWrong])

  const nextLabel = room.isFinal ? 'See the awards' : room.roundNumber === NORMAL_ROUNDS ? 'On to the Quackpot' : 'Next question'

  return (
    <>
      <div className="content">
        {yours && <YourResult result={yours} badge={room.yourBadge} />}
        <Heckle line={room.heckle} />

        <section className="card answer-card">
          <p className="answer-question">{room.question!.text}</p>
          <p className="answer-label">The answer</p>
          <p className="answer-text">{room.correctAnswer}</p>
        </section>

        {isHost && (
          <button type="button" className="link-button skip" onClick={() => setIsSkipping(true)}>
            Bad question? Skip it
          </button>
        )}

        <section>
          <h2>Scores</h2>
          {isHost && <p className="hint above-list">Not fair? Tap a result to change it.</p>}
          <ul className="results">
            {byScore.map((player) => {
              const result = results.find((candidate) => candidate.playerId === player.id)
              return (
                <ResultRow
                  key={player.id}
                  player={player}
                  result={result}
                  isYou={player.id === room.youId}
                  onToggle={isHost && result ? () => send({ type: 'correct', playerId: player.id, correct: !result.correct }) : undefined}
                />
              )
            })}
          </ul>
        </section>
      </div>

      <div className="bottom">
        {isHost ? (
          <div className="next-row">
            <button type="button" className="button" onClick={() => send({ type: 'next' })}>
              {nextLabel}
            </button>
            <button type="button" className="button secondary wait" disabled={room.isOnHold} onClick={() => send({ type: 'wait' })}>
              {room.isOnHold ? 'Waiting' : 'Wait'}
            </button>
          </div>
        ) : (
          <p className="bottom-note">Waiting for {host?.name ?? 'the host'} to go on</p>
        )}
      </div>

      {isSkipping && (
        <ConfirmDialog
          title="Skip this question?"
          text="It won’t count. Everyone gets their wager back and a new question starts."
          confirmLabel="Skip it"
          cancelLabel="Keep it"
          onConfirm={() => send({ type: 'skip' })}
          onCancel={() => setIsSkipping(false)}
        />
      )}
    </>
  )
}

function YourResult({ result, badge }: { result: ResultView; badge: StreakBadge | null }) {
  const points = `${result.points > 0 ? '+' : ''}${pointsLabel(result.points)}`.replace('-', '−')
  if (result.correct) {
    return (
      <div className="your-result right">
        <p className="shout">Right!</p>
        <p>{points}</p>
        <Badge badge={badge} />
      </div>
    )
  }
  return (
    <div className="your-result wrong">
      <p className="shout">Quack!</p>
      <p>
        {result.answered ? 'Not this time.' : 'No answer in time.'} {points}
      </p>
      <Badge badge={badge} />
    </div>
  )
}

/** For three, five, seven or ten in a row, right or wrong. */
function Badge({ badge }: { badge: StreakBadge | null }) {
  if (!badge) return null
  return (
    <p className="streak-badge">
      <Emoji>{badge.emoji}</Emoji> {badge.name} <span>{badge.streak} in a row</span>
    </p>
  )
}

type ResultRowProps = { player: PlayerView; result?: ResultView; isYou: boolean; onToggle?: () => void }

function ResultRow({ player, result, isYou, onToggle }: ResultRowProps) {
  const mark = result && (
    <>
      <span aria-hidden="true">{result.correct ? '✓' : '✗'}</span> {result.wager}
    </>
  )
  const markClass = `mark ${result?.correct ? 'right' : 'wrong'}`
  return (
    <li className={isYou ? 'card you' : 'card'}>
      <Avatar player={player} size={48} />
      <div className="result-text">
        <strong>{player.name}</strong>
        <span>{result ? result.answer || 'No answer' : 'Just joined'}</span>
      </div>
      {onToggle ? (
        <button type="button" className={markClass} onClick={onToggle} aria-label={`Mark ${player.name} ${result?.correct ? 'wrong' : 'right'}`}>
          {mark}
        </button>
      ) : (
        result && <span className={markClass}>{mark}</span>
      )}
      <span className="score">{player.score}</span>
    </li>
  )
}
