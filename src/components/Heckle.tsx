import type { HeckleLine } from '../../shared/humor.ts'
import { Emoji } from './Emoji.tsx'

/** A remark from data/humor.json. The server decides who gets one, and when. */
export function Heckle({ line }: { line: HeckleLine | null }) {
  if (!line) return null
  return (
    <p className="heckle">
      <Emoji>{line.emoji}</Emoji> {line.text}
    </p>
  )
}
