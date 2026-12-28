import type { Award, CategoryInfo, PlayerView } from '../../shared/types.ts'
import { Avatar } from '../components/Avatar.tsx'
import { CategorySelect } from '../components/CategorySelect.tsx'
import { categoryLabel } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

export function AwardsScreen({ room, isHost, send, categories }: GameScreenProps & { categories: CategoryInfo[] }) {
  const { awards, yourAward } = room
  const byScore = [...room.players].sort((a, b) => b.score - a.score)
  const host = room.players.find((player) => player.id === room.hostId)
  const isAlreadyShown = awards.some((award) => award.playerIds.includes(room.youId))

  return (
    <>
      <div className="content">
        <section className="awards">
          {awards.map((award) => (
            <AwardCard key={award.id} award={award} players={room.players} />
          ))}
        </section>

        {yourAward && !isAlreadyShown && (
          <section className="panel your-award">
            <h2>Just for you</h2>
            <p className="award-title">{yourAward.title}</p>
            <p>{yourAward.detail}</p>
          </section>
        )}

        <section>
          <h2>Final scores</h2>
          <ol className="standings">
            {byScore.map((player) => (
              <li key={player.id} className={player.id === room.youId ? 'you' : ''}>
                <span className="rank">{player.rank}</span>
                <Avatar player={player} size={44} />
                <span className="standing-name">{player.name}</span>
                <span className="score">{player.score}</span>
              </li>
            ))}
          </ol>
        </section>

        <NextCategory room={room} categories={categories} send={send} />
      </div>

      <div className="bottom">
        {isHost ? (
          <>
            <button type="button" className="button" onClick={() => send({ type: 'start' })}>
              Play again
            </button>
            <button type="button" className="link-button" onClick={() => send({ type: 'toLobby' })}>
              Change the game options
            </button>
          </>
        ) : (
          <p className="bottom-note">{host?.name ?? 'The host'} can start another game</p>
        )}
      </div>
    </>
  )
}

function AwardCard({ award, players }: { award: Award; players: PlayerView[] }) {
  const winners = players.filter((player) => award.playerIds.includes(player.id))
  if (winners.length === 0) return null
  return (
    <article className={award.id === 'topDuck' ? 'card award top' : 'card award'}>
      <div className="award-ducks">
        {winners.slice(0, 3).map((player) => (
          <Avatar key={player.id} player={player} size={award.id === 'topDuck' ? 88 : 64} />
        ))}
      </div>
      <div>
        <p className="award-title">{award.title}</p>
        <p className="award-name">{winners.map((player) => player.name).join(' & ')}</p>
        <p>{award.detail}</p>
      </div>
    </article>
  )
}

/** The winner chooses what the next game is about, if that option is on. */
function NextCategory({ room, categories, send }: Pick<GameScreenProps, 'room' | 'send'> & { categories: CategoryInfo[] }) {
  const picker = room.players.find((player) => player.id === room.pickerId)
  if (!picker) return null

  if (picker.id === room.youId) {
    return (
      <section className="panel">
        <h2>You pick the next category</h2>
        <CategorySelect categories={categories} value={room.settings.category} onChange={(category) => send({ type: 'pickCategory', category })} />
      </section>
    )
  }
  return (
    <section className="panel">
      <h2>Next game</h2>
      <p>
        {room.pickerDone
          ? `${picker.name} picked ${categoryLabel(room.settings.category)}.`
          : `${picker.name} won, so they get to pick the next category.`}
      </p>
    </section>
  )
}
