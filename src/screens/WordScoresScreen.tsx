import { Heckle } from '../components/Heckle.tsx'
import { ScoreList } from '../components/ScoreList.tsx'
import type { GameScreenProps } from './RoomScreen.tsx'

/** The points after each round. */
export function WordScoresScreen({ room, isHost, isNewResult, send }: GameScreenProps & { isNewResult: boolean }) {
  const yours = room.results!.find((result) => result.playerId === room.youId)
  const host = room.players.find((player) => player.id === room.hostId)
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
            <button type="button" className="link-button" onClick={() => send({ type: 'back' })}>
              Back to the answers
            </button>
          </>
        ) : (
          <p className="bottom-note">Waiting for {host?.name ?? 'the host'} to go on</p>
        )}
      </div>
    </>
  )
}
