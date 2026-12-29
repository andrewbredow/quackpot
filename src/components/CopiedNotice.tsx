import { useEffect, useState } from 'react'
import type { HeckleLine } from '../../shared/humor.ts'
import { Emoji } from './Emoji.tsx'

const SHOW_MS = 6000

/** Tells you that someone looked at your answer. With more of them, one after the other. */
export function CopiedNotice({ lines }: { lines: HeckleLine[] }) {
  const [seen, setSeen] = useState(0)
  const line = lines[seen]

  useEffect(() => {
    if (!line) return
    const timer = setTimeout(() => setSeen(seen + 1), SHOW_MS)
    return () => clearTimeout(timer)
  }, [seen, line === undefined])

  if (!line) return null
  return (
    <button key={seen} type="button" className="copied-notice" role="status" onClick={() => setSeen(seen + 1)}>
      <span>
        <Emoji>{line.emoji}</Emoji> {line.text}
      </span>
    </button>
  )
}
