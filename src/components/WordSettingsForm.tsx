import { MINI_GAME, WORD_CATEGORIES_CHOICES, WORD_ROUNDS_CHOICES, WORD_SECONDS_CHOICES } from '../../shared/config.ts'
import type { Settings, SettingsChanges } from '../../shared/types.ts'
import { describeSeconds } from '../labels.ts'
import { Choice, Switch } from './Choice.tsx'

type Props = { settings: Settings; onChange: (changes: SettingsChanges) => void }

const asOptions = (numbers: number[]) => numbers.map((number) => ({ value: String(number), label: String(number) }))

/** The host's options for Quackronym. */
export function WordSettingsForm({ settings, onChange }: Props) {
  const { rounds, categories, seconds, stackingPoints } = settings.words
  return (
    <section className="panel settings">
      <h2>Game options</h2>
      <Choice label="Rounds, each with a new letter" value={String(rounds)} onChange={(rounds) => onChange({ words: { rounds: Number(rounds) } })} options={asOptions(WORD_ROUNDS_CHOICES)} />
      <Choice
        label="Categories in each round"
        value={String(categories)}
        onChange={(categories) => onChange({ words: { categories: Number(categories) } })}
        options={WORD_CATEGORIES_CHOICES.map((number) => ({ value: String(number), label: number === MINI_GAME ? `Mini: ${number}` : String(number) }))}
      />
      <label className="field">
        <span className="field-label">Time to write</span>
        <select value={seconds} onChange={(event) => onChange({ words: { seconds: Number(event.target.value) } })}>
          {WORD_SECONDS_CHOICES.map((seconds) => (
            <option key={seconds} value={seconds}>
              {describeSeconds(seconds)}
            </option>
          ))}
        </select>
      </label>
      <Switch
        label="Stacking points"
        hint="A point for every word with the letter. Peter Pan gets 2"
        isOn={stackingPoints}
        onChange={(stackingPoints) => onChange({ words: { stackingPoints } })}
      />
      <Switch label="Heckles" hint="Sarcastic remarks about how it’s going" isOn={settings.heckles} onChange={(heckles) => onChange({ heckles })} />
      <Switch label="Open room" hint="Anyone can see it on the home screen" isOn={settings.isPublic} onChange={(isPublic) => onChange({ isPublic })} />
    </section>
  )
}

/** The rules in four lines, for everyone in the lobby. */
export function WordRules() {
  return (
    <section className="panel">
      <h2>How it works</h2>
      <ul className="plain-list rules">
        <li>Everyone gets the same letter and the same list. Write one answer for each category.</li>
        <li>Your answer has to start with the letter. For people, a last name works too.</li>
        <li>If someone else has the same answer, neither of you gets a point.</li>
        <li>Doesn’t fit the category? It’s out when more than half of the others give it a thumbs down.</li>
      </ul>
    </section>
  )
}
