import { useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { ScoreList } from '../components/ScoreList.tsx'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The points after each round. */
export function WordScoresScreen({ room, isHost, isNewResult, send }: GameScreenProps & { isNewResult: boolean }) {
  const yours = room.results!.find((result) => result.playerId === room.youId)
  const host = room.players.find((player) => player.id === room.hostId)
  const [isEnding, setIsEnding] = useState(false)
  const isLast = room.roundNumber >= room.settings.words.rounds

  return (
    <>
      <div className="content">
        {yours && (
          <div className="your-result">
            <p className="shout">{yours.points === 1 ? '1 point' : `${yours.points} points`}</p>
            <p>{yours.answered ? `${yours.answer} this round` : 'You handed in an empty page'}</p>
          </div>
        )}
        <Heckle line={room.heckle} />
        <ScoreList room={room} isHost={false} isNew={isNewResult} send={send} />
      </div>

      <div className="bottom">
        {isHost ? (
          <>
            <button type="button" className="button" onClick={() => send({ type: 'next' })}>
              {isLast ? 'See the awards' : 'Next round'}
            </button>
            <div className="score-links">
              <button type="button" className="link-button" onClick={() => send({ type: 'back' })}>
                Back to the answers
              </button>
              {!isLast && (
                <button type="button" className="link-button" onClick={() => setIsEnding(true)}>
                  End game
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="bottom-note">Waiting for {host?.name ?? 'the host'} to go on</p>
            <button type="button" className="link-button" onClick={() => send({ type: 'lookBack', category: room.settings.words.categories })}>
              Back to the answers
            </button>
          </>
        )}
      </div>

      {isEnding && (
        <ConfirmDialog
          title="End the game?"
          text="You skip the rounds that are left and go to the awards and the final scores."
          confirmLabel="End game"
          cancelLabel="Play on"
          onConfirm={() => send({ type: 'endGame' })}
          onCancel={() => setIsEnding(false)}
        />
      )}
    </>
  )
}
