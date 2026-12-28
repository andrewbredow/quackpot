import { useEffect, useState } from 'react'

/** Whole seconds left, updating as time passes. Null when nothing is counting down. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (endsAt === null) return
    setNow(performance.now())
    const timer = setInterval(() => setNow(performance.now()), 200)
    return () => clearInterval(timer)
  }, [endsAt])
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000))
}

export function Countdown({ endsAt, total }: { endsAt: number | null; total: number }) {
  const secondsLeft = useSecondsLeft(endsAt)
  if (secondsLeft === null) return null
  const share = Math.min(1, secondsLeft / total)
  return (
    <div className={secondsLeft <= 5 ? 'countdown hurry' : 'countdown'} role="timer">
      <div className="countdown-track">
        <div className="countdown-bar" style={{ transform: `scaleX(${share})` }} />
      </div>
      <span className="countdown-number">{secondsLeft}</span>
    </div>
  )
}
