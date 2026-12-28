import { useEffect, useState } from 'react'
import type { HeckleLine } from '../../shared/humor.ts'
import { Heckle } from './Heckle.tsx'

const SHOW_MS = 5000

/**
 * A remark after the host skipped a question. It covers the top bar for a
 * moment, so the new question stays readable and nothing moves.
 */
export function SkippedBanner({ line }: { line: HeckleLine }) {
  const [isShown, setIsShown] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setIsShown(false), SHOW_MS)
    return () => clearTimeout(timer)
  }, [])

  if (!isShown) return null
  return (
    <div className="skipped-banner" role="status" onClick={() => setIsShown(false)}>
      <Heckle line={line} />
    </div>
  )
}
