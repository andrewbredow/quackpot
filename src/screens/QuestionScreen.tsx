import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_ANSWER_LENGTH } from '../../shared/config.ts'
import { Countdown, useSecondsLeft } from '../components/Countdown.tsx'
import { WagerPicker } from '../components/WagerPicker.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import { DIFFICULTY_LABELS } from '../labels.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

export function QuestionScreen({ room, endsAt, send }: GameScreenProps) {
  const question = room.question!
  const [answer, setAnswer] = useState('')
  const [wager, setWager] = useState<number | null>(null)
  const secondsLeft = useSecondsLeft(endsAt)
  const wagersRef = useRef<HTMLElement>(null)

  const isLockedIn = room.yourAnswer !== null
  const hasWager = room.isFinal || wager !== null
  const canLockIn = answer.trim() !== '' && hasWager

  function lockIn() {
    send({ type: 'answer', answer, wager })
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (canLockIn) lockIn()
    else if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur() // hides the keyboard
  }
  function chooseOption(option: string) {
    setAnswer(option)
    // On small phones the wagers are below the options.
    if (wager === null) wagersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }

  // Out of time: send whatever is there.
  useEffect(() => {
    if (secondsLeft === 0 && !isLockedIn) lockIn()
  }, [secondsLeft === 0])

  const buttonText = !answer.trim() ? 'Give your answer' : !hasWager ? 'Pick your wager' : 'Lock it in'

  return (
    <>
      <Countdown secondsLeft={secondsLeft} total={room.settings.answerSeconds} />
      <p className="category">
        {question.category} <span>{DIFFICULTY_LABELS[question.difficulty]}</span>
      </p>
      <h1 className={question.text.length > 110 ? 'question long' : 'question'}>{question.text}</h1>

      {isLockedIn ? (
        <section className="panel locked-in">
          <h2>Locked in!</h2>
          <p className="big-text">{room.yourAnswer || 'No answer'}</p>
          {room.yourWager !== null && <p>Wager: {room.yourWager}</p>}
          <WaitingFor players={room.players} />
        </section>
      ) : (
        <form onSubmit={submit} className="answer-form">
          {question.options ? (
            <Options options={question.options} chosen={answer} onChoose={chooseOption} />
          ) : (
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

          {room.isFinal ? (
            <p className="final-stake">You wagered {room.yourWager ?? 0}</p>
          ) : (
            <section ref={wagersRef} className="wager-section">
              <h2>Your wager</h2>
              <WagerPicker left={room.yourWagersLeft} chosen={wager} onChoose={setWager} />
            </section>
          )}

          <div className="bottom">
            <button className="button" disabled={!canLockIn}>
              {buttonText}
            </button>
          </div>
        </form>
      )}
    </>
  )
}

type OptionsProps = { options: string[]; chosen: string; onChoose: (option: string) => void }

function Options({ options, chosen, onChoose }: OptionsProps) {
  // Short options fit next to each other, which saves scrolling.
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
