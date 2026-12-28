import { ANSWER_SECONDS_CHOICES, ROUNDS_CHOICES } from '../../shared/config.ts'
import type { CategoryInfo, Settings } from '../../shared/types.ts'
import { CategorySelect } from './CategorySelect.tsx'
import { Choice, Switch } from './Choice.tsx'

type Props = {
  settings: Settings
  questionCount: number
  categories: CategoryInfo[]
  hasRatings: boolean // without our own ratings there is nothing to choose
  onChange: (changes: Partial<Settings>) => void
}

/** The host's game options. Every change goes to the server right away. */
export function SettingsForm({ settings, questionCount, categories, hasRatings, onChange }: Props) {
  const needed = settings.rounds + 1 // and the final
  return (
    <section className="panel settings">
      <h2>Game options</h2>

      <CategorySelect categories={categories} value={settings.category} onChange={(category) => onChange({ category })} />

      <Choice
        label="Questions, and then the final"
        value={String(settings.rounds)}
        onChange={(rounds) => onChange({ rounds: Number(rounds) })}
        options={ROUNDS_CHOICES.map((rounds) => ({ value: String(rounds), label: String(rounds) }))}
      />
      <Choice
        label="Difficulty"
        value={settings.difficulty}
        onChange={(difficulty) => onChange({ difficulty })}
        options={[
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' },
          { value: 'mixed', label: 'Mixed' },
        ]}
      />
      {hasRatings && (
        <div>
          <Choice
            label="Difficulty ratings"
            value={settings.ratings}
            onChange={(ratings) => onChange({ ratings })}
            options={[
              { value: 'everyday', label: 'Everyday' },
              { value: 'original', label: 'Original' },
            ]}
          />
          <p className="hint field-note">
            {settings.ratings === 'everyday' ? 'Easy means most people would know it.' : 'As rated by the sites the questions come from.'}
          </p>
        </div>
      )}
      <Choice
        label="Answers"
        value={settings.mode}
        onChange={(mode) => onChange({ mode })}
        options={[
          { value: 'typed', label: 'Typed' },
          { value: 'choice', label: 'Multiple choice' },
        ]}
      />

      <label className="field">
        <span className="field-label">Time to answer</span>
        <select value={settings.answerSeconds} onChange={(event) => onChange({ answerSeconds: Number(event.target.value) })}>
          {ANSWER_SECONDS_CHOICES.map((seconds) => (
            <option key={seconds} value={seconds}>
              {seconds} seconds
            </option>
          ))}
        </select>
      </label>

      <Switch label="True or false questions" isOn={settings.trueFalse} onChange={(trueFalse) => onChange({ trueFalse })} />
      <Switch label="Winner picks the next category" isOn={settings.winnerPicks} onChange={(winnerPicks) => onChange({ winnerPicks })} />
      <Switch
        label="Heckles"
        hint="Sarcastic remarks about how it’s going"
        isOn={settings.heckles}
        onChange={(heckles) => onChange({ heckles })}
      />
      <Switch
        label="Open room"
        hint="Anyone can see it on the home screen"
        isOn={settings.isPublic}
        onChange={(isPublic) => onChange({ isPublic })}
      />

      <p className="hint">
        {questionCount >= needed
          ? `${questionCount.toLocaleString('en')} questions fit these options.`
          : `Only ${questionCount} of the ${needed} questions you need fit these options. We’ll add some of another difficulty.`}
      </p>
    </section>
  )
}
