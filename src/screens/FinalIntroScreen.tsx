import { finalIntro } from '../../data/humor.json'
import { finalWagersFor } from '../../shared/config.ts'
import { PotDuck } from '../components/Duck.tsx'
import type { GameScreenProps } from './RoomScreen.tsx'

/** What the final is, for the three seconds before the vote starts by itself. */
export function FinalIntroScreen({ room, you }: GameScreenProps) {
  const [none, some, most] = finalWagersFor(room.settings.rounds)
  const steps = [
    ['Vote', 'How hard is it?'],
    ['Bet', `${none}, ${some} or ${most}`],
    ['Answer', room.settings.heckles ? finalIntro.answer : finalIntro.plain],
  ]
  return (
    <div className="content final-intro">
      <p>Final round</p>
      <h1>The Quackpot</h1>
      <PotDuck duck={you.duck} />
      <ol className="panel steps">
        {steps.map(([name, line], index) => (
          <li key={name}>
            <span className="step-number">{index + 1}</span>
            <strong>{name}</strong>
            <span>{line}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
