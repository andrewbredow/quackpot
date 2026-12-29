import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_ANSWER_LENGTH } from '../../shared/config.ts'
import { useSecondsLeft } from '../components/Countdown.tsx'
import { Clues, HelperButtons } from '../components/Helpers.tsx'
import { FitText } from '../components/FitText.tsx'
import { LockedIn } from '../components/LockedIn.tsx'
import { WagerPicker } from '../components/WagerPicker.tsx'
import { DIFFICULTY_LABELS } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

/** Asks the question. Stays on screen while the answers are checked. */
export function QuestionScreen({ room, you, endsAt, send, reactions, react }: GameScreenProps) {
  const question = room.question!
  const [answer, setAnswer] = useState('')
  const [wager, setWager] = useState<number | null>(null)
  const isCalculating = room.phase === 'calculating'
  const isOutOfTime = useSecondsLeft(endsAt) === 0 && !isCalculating
  const wagersRef = useRef<HTMLElement>(null)

  const isLockedIn = room.yourAnswer !== null
  const hasAnswer = answer.trim() !== ''
  const hasWager = room.isFinal || wager !== null
  // Four options and ten wagers don't fit on a small phone together, so the
  // wagers take the place of the options once you have picked one.
  const hasTwoSteps = question.options?.length === 4 && !room.isFinal

  function lockIn() {
    send({ type: 'answer', answer, wager })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (hasAnswer && hasWager) return lockIn()
    // Close the keyboard, which covers the wagers, and point them out.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (hasAnswer) wagersRef.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  }

  // Breadcrumbs may take away the option you had picked.
  useEffect(() => {
    if (answer && question.options && !question.options.includes(answer)) setAnswer('')
  }, [question.options?.length])

  // Out of time: send whatever is there.
  useEffect(() => {
    if (isOutOfTime && !isLockedIn) lockIn()
  }, [isOutOfTime])

  const header = (
    <>
      <p className="category">
        {question.category}
        {/* Everyone has just heard how hard the final is. */}
        <span>{room.isFinal ? `You bet ${room.yourWager ?? 0}` : DIFFICULTY_LABELS[question.difficulty]}</span>
      </p>
      <FitText text={question.text} />
    </>
  )

  if (isLockedIn || isCalculating) {
    return (
      <div className="content waiting">
        {header}
        <LockedIn room={room} you={you} reactions={reactions} react={react} />
      </div>
    )
  }

  const wagers = (
    <section ref={wagersRef} className="wager-section">
      <h2>Your wager</h2>
      <WagerPicker rounds={room.settings.rounds} left={room.yourWagersLeft} chosen={wager} onChoose={setWager} />
    </section>
  )

  return (
    <form onSubmit={submit} className="question-form">
      <div className="content">
        {header}
        <Clues room={room} />

        {!question.options && (
          <input
            className="answer-input"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            maxLength={MAX_ANSWER_LENGTH}
            placeholder="Type your answer"
            aria-label="Your answer"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
        )}
        {question.options && !(hasTwoSteps && hasAnswer) && (
          <Options options={question.options} chosen={answer} onChoose={setAnswer} />
        )}
        {hasTwoSteps && hasAnswer && (
          <div className="card chosen-answer">
            <p>
              Your answer <strong>{answer}</strong>
            </p>
            <button type="button" className="link-button" onClick={() => setAnswer('')}>
              Change
            </button>
          </div>
        )}
        {!room.isFinal && (!hasTwoSteps || hasAnswer) && wagers}
      </div>

      <div className="bottom answer-bar">
        {room.yourHelpers && <HelperButtons room={room} endsAt={endsAt} send={send} />}
        <button
          className="button"
          disabled={!hasAnswer}
          // Keep the keyboard open until the tap is done. If it closed right
          // away, the button would move out from under the finger.
          onMouseDown={(event) => event.preventDefault()}
        >
          {!hasAnswer ? 'Give your answer' : !hasWager ? 'Pick your wager' : 'Lock it in'}
        </button>
      </div>
    </form>
  )
}

type OptionsProps = { options: string[]; chosen: string; onChoose: (option: string) => void }

function Options({ options, chosen, onChoose }: OptionsProps) {
  // Short options fit next to each other.
  const areShort = options.every((option) => option.length <= 12)
  return (
    <div className={areShort ? 'options side-by-side' : 'options'} role="group" aria-label="Your answer">
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={option === chosen} onClick={() => onChoose(option)}>
          {option}
        </button>
      ))}
    </div>
  )
}
