import { useEffect, useState, type CSSProperties } from 'react'

/** Whole seconds left, updating as time passes. Null when nothing is counting down. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const secondsUntil = () => (endsAt === null ? null : Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)))
  const [secondsLeft, setSecondsLeft] = useState(secondsUntil)
  useEffect(() => {
    setSecondsLeft(secondsUntil())
    if (endsAt === null) return
    // React only draws again when the number is a different one.
    const timer = setInterval(() => setSecondsLeft(secondsUntil()), 100)
    return () => clearInterval(timer)
  }, [endsAt])
  return secondsLeft
}

type Props = {
  endsAt: number | null
  total: number // seconds
  /** Leaves an empty space, so that the rest of the screen stays where it is. */
  isOver?: boolean
}

export function Countdown({ endsAt, total, isOver = false }: Props) {
  const secondsLeft = useSecondsLeft(endsAt)
  if (endsAt === null || secondsLeft === null) return null
  return (
    <div className={`countdown ${isOver ? 'over' : secondsLeft <= 5 ? 'hurry' : ''}`} role="timer">
      <div className="countdown-track">
        <Bar key={endsAt} endsAt={endsAt} total={total} secondsLeft={secondsLeft} />
      </div>
      <span className="countdown-number">{secondsLeft}</span>
    </div>
  )
}

/**
 * The bar is one long CSS animation, which the browser runs by itself and
 * smoothly. It starts partway: a negative delay skips the time already gone.
 */
function Bar({ endsAt, total, secondsLeft }: { endsAt: number; total: number; secondsLeft: number }) {
  const [gone] = useState(() => total - (endsAt - performance.now()) / 1000)
  const style = {
    animationDuration: `${total}s`,
    animationDelay: `${-gone}s`,
    // Only for people who switched off animations: one step a second.
    '--share': Math.min(1, secondsLeft / total),
  } as CSSProperties
  return <div className="countdown-bar" style={style} />
}
