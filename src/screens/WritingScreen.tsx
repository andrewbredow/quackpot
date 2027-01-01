import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { MAX_WORD_LENGTH } from '../../shared/config.ts'
import type { WordCategory } from '../../shared/wordCategories.ts'
import { countStack, isBlank, isSameAnswer, startsWithLetter } from '../../shared/wordMatching.ts'
import { Countdown, useSecondsLeft } from '../components/Countdown.tsx'
import { Egg } from '../components/Egg.tsx'
import { WaitingFor } from '../components/WaitingFor.tsx'
import type { GameScreenProps } from './RoomScreen.tsx'

/** While writing, the server gets a copy this often, in case the phone drops out. */
const SAVE_MS = 3000

/** The list of categories, with a field for each. */
export function WritingScreen({ room, endsAt, send }: GameScreenProps) {
  const { letter, categories, yourAnswers, isDone } = room.words!
  const [answers, setAnswers] = useState(() => categories.map((_, index) => yourAnswers[index] ?? ''))
  const isOutOfTime = useSecondsLeft(endsAt) === 0
  const listRef = useRef<HTMLOListElement>(null)
  const latest = useRef(answers)
  latest.current = answers

  const filled = answers.filter((answer) => !isBlank(answer)).length

  function handIn(isDone: boolean) {
    send({ type: 'sheet', answers: latest.current, isDone })
  }

  // Also after a lost connection: the server then says what it has, and that is
  // compared again.
  const saved = useRef(answers.join('\n'))
  const known = yourAnswers.join('\n')
  useEffect(() => {
    saved.current = known
  }, [known])
  const saveTimer = useRef(0)
  useEffect(() => {
    if (isDone || saveTimer.current || answers.join('\n') === saved.current) return
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = 0
      saved.current = latest.current.join('\n')
      handIn(false)
    }, SAVE_MS)
  }, [answers, known])
  // Done means everything has been sent.
  useEffect(() => {
    if (isDone) stopSaving()
    return stopSaving
  }, [isDone])
  function stopSaving() {
    clearTimeout(saveTimer.current)
    saveTimer.current = 0
  }

  useEffect(() => {
    if (isOutOfTime && !isDone) handIn(true)
  }, [isOutOfTime])

  /** Enter goes to the next field, and closes the keyboard after the last one. */
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const next = listRef.current!.querySelectorAll('input')[index + 1]
    if (next) {
      // First to its place, so that Safari has no reason to slide the page, see visibleHeight.ts.
      next.scrollIntoView({ block: 'center' })
      next.focus({ preventScroll: true })
    }
    else event.currentTarget.blur()
  }

  return (
    <div className="writing">
      <div className="letter-bar">
        <Egg letter={letter} />
        <span className="visually-hidden">The letter is {letter}</span>
        <Countdown endsAt={endsAt} total={room.settings.words.seconds} />
      </div>

      {isDone ? (
        <>
          <div className="content written">
            <div className="your-result">
              <p className="shout">Pens down!</p>
              <p>{filled === categories.length ? 'You filled in every single one.' : `You filled in ${filled} of ${categories.length}.`}</p>
            </div>
            <WaitingFor players={room.players} />
          </div>
          <div className="bottom">
            <button type="button" className="button secondary small" onClick={() => handIn(false)}>
              Wait, one more thing
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="content">
            <ol className="word-list" ref={listRef}>
              {categories.map((category, index) => (
                <li key={category.text}>
                  <label htmlFor={`word-${index}`}>
                    <span className="word-number">{index + 1}</span>
                    {category.text}
                  </label>
                  <div className="word-field">
                    <input
                      id={`word-${index}`}
                      value={answers[index]}
                      onChange={(event) => setAnswers(answers.with(index, event.target.value))}
                      onKeyDown={(event) => onKeyDown(event, index)}
                      maxLength={MAX_WORD_LENGTH}
                      placeholder={`${letter}…`}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      enterKeyHint={index === categories.length - 1 ? 'done' : 'next'}
                    />
                    <Check answers={answers} index={index} letter={letter} categories={categories} canStack={room.settings.words.stackingPoints} />
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="bottom">
            <button type="button" className="button" disabled={filled === 0} onClick={() => handIn(true)}>
              {filled === categories.length ? 'All done' : filled === 0 ? `Think of a word with ${letter}` : `Done with ${filled} of ${categories.length}`}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

type CheckProps = { answers: string[]; index: number; letter: string; categories: WordCategory[]; canStack: boolean }

/** What the game can tell already: a wrong letter, a word you've used, or stacking points. */
function Check({ answers, index, letter, categories, canStack }: CheckProps) {
  const answer = answers[index]
  if (isBlank(answer) || /^\s*(t|th|the|a|an)$/i.test(answer)) return null // it may become "The ..."
  const hasLetter = (place: number) => startsWithLetter(answers[place], letter, categories[place].isPerson)
  if (!hasLetter(index)) {
    // Someone's first name comes before the last name that has the letter.
    if (categories[index].isPerson && !/\s\S/.test(answer.trim())) return <span className="word-check">Last name?</span>
    return <span className="word-check bad">Not {letter}</span>
  }
  const isUsed = answers.some((other, place) => place < index && !isBlank(other) && hasLetter(place) && isSameAnswer(other, answer))
  if (isUsed) return <span className="word-check bad">Used</span>
  const stack = canStack ? countStack(answer, letter, categories[index].isPerson) : 0
  return stack > 1 ? <span className="word-check good">+{stack}</span> : null
}
