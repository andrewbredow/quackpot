import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Action, PlayerView, ResultView, RoomView } from '../../shared/types.ts'
import { signed } from '../labels.ts'
import { Avatar } from './Avatar.tsx'

const LOOK_FIRST_MS = 1000 // the old scores stay this long
const MOVE_MS = 800

const wantsNoMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type Props = { room: RoomView; isHost: boolean; isNew: boolean; send: (action: Action) => void }

/**
 * Everyone's points for this question. New results start with the scores from
 * before it, in that order; then the totals count and the rows slide.
 */
export function ScoreList({ room, isHost, isNew, send }: Props) {
  const [isBefore, setIsBefore] = useState(() => isNew && !wantsNoMotion())
  useEffect(() => {
    if (!isBefore) return
    const timer = setTimeout(() => setIsBefore(false), LOOK_FIRST_MS)
    return () => clearTimeout(timer)
  }, [isBefore])

  const rows = room.players
    .map((player) => {
      const result = room.results!.find((candidate) => candidate.playerId === player.id)
      return { player, result, total: isBefore ? player.score - (result?.points ?? 0) : player.score }
    })
    .sort((a, b) => b.total - a.total) // equal ones stay in the order they joined
  const { listRef, areMoving } = useSlidingRows(rows.map(({ player }) => player.id).join())

  return (
    <section>
      <div className="results-head">
        <h2>Scores</h2>
        <span aria-hidden="true">Points</span>
        <span aria-hidden="true">Total</span>
      </div>
      {isHost && <p className="hint above-list">Not fair? Tap a result to change it.</p>}
      <ul className="results" ref={listRef} aria-busy={isBefore || areMoving}>
        {rows.map(({ player, result, total }) => (
          <ResultRow
            key={player.id}
            player={player}
            result={result}
            total={total}
            isYou={player.id === room.youId}
            // Not while the rows move, or you'd tap someone else's.
            isDisabled={areMoving}
            onToggle={isHost && result ? () => send({ type: 'correct', playerId: player.id, correct: !result.correct }) : undefined}
          />
        ))}
      </ul>
    </section>
  )
}

/**
 * Slides rows to their new places when `order` changes: React has already put
 * them there, so each one starts from where it was and moves home. Only with
 * transforms, which phones do smoothly, also with twenty rows.
 */
function useSlidingRows(order: string) {
  const listRef = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<Element, number>())
  const [areMoving, setAreMoving] = useState(false)

  // Where the rows are on screen right now, even halfway through a slide.
  const measure = () => {
    const top = listRef.current!.getBoundingClientRect().top
    return new Map([...listRef.current!.children].map((row) => [row, row.getBoundingClientRect().top - top]))
  }
  const running = useRef<Animation[]>([])
  const orderShown = useRef(order)
  if (order !== orderShown.current && listRef.current) places.current = measure() // before React moves them

  useLayoutEffect(() => {
    if (order === orderShown.current) return
    orderShown.current = order
    for (const animation of running.current) animation.cancel()
    if (wantsNoMotion()) return
    running.current = [...measure()].flatMap(([row, place]) => {
      const distance = (places.current.get(row) ?? place) - place
      if (Math.abs(distance) < 1) return []
      const zIndex = distance > 0 ? 1 : 0 // whoever climbs goes over the others
      return row.animate([{ transform: `translateY(${distance}px)`, zIndex }, { transform: 'none', zIndex }], { duration: MOVE_MS, easing: 'ease-in-out' })
    })
    setAreMoving(running.current.length > 0)
    const mine = running.current
    Promise.all(mine.map((animation) => animation.finished)).then(
      () => setAreMoving(false),
      () => {}, // a newer slide took over
    )
  })
  return { listRef, areMoving }
}

type ResultRowProps = { player: PlayerView; result?: ResultView; total: number; isYou: boolean; isDisabled: boolean; onToggle?: () => void }

function ResultRow({ player, result, total, isYou, isDisabled, onToggle }: ResultRowProps) {
  const shown = useCounting(total)
  return (
    <li className={isYou ? 'card you' : 'card'}>
      <Avatar player={player} size={48} />
      <div className="result-text">
        <strong>{player.name}</strong>
        <span>{result ? result.answer || 'No answer' : 'Just joined'}</span>
      </div>
      {result && <Mark player={player} result={result} isDisabled={isDisabled} onToggle={onToggle} />}
      <span className="score">
        <span className="visually-hidden">Total </span>
        {shown}
      </span>
    </li>
  )
}

type MarkProps = { player: PlayerView; result: ResultView; isDisabled: boolean; onToggle?: () => void }

/** The points for this question, and the bet if they don't already show it. */
function Mark({ player, result: { correct, points, wager }, isDisabled, onToggle }: MarkProps) {
  const color = correct ? 'right' : points < 0 ? 'lost' : 'none'
  const showsBet = Math.abs(points) !== wager
  const spoken = `${correct ? 'Right' : 'Wrong'}, ${points < 0 ? 'minus ' : ''}${Math.abs(points)} points${showsBet ? `, bet ${wager}` : ''}`
  const content = (
    <span aria-hidden="true">
      {signed(points)}
      {showsBet && <small>bet {wager}</small>}
    </span>
  )
  if (!onToggle) {
    return (
      <span className={`mark ${color}`}>
        <span className="visually-hidden">{spoken}</span>
        {content}
      </span>
    )
  }
  return (
    <button type="button" className={`mark ${color}`} disabled={isDisabled} onClick={onToggle} aria-label={`Mark ${player.name} ${correct ? 'wrong' : 'right'}. Now: ${spoken}`}>
      {content}
    </button>
  )
}

/** Counts from the number it showed to the new one. */
function useCounting(target: number): number {
  const [shown, setShown] = useState(target)
  const shownRef = useRef(target)
  useEffect(() => {
    const from = shownRef.current
    const show = (value: number) => setShown((shownRef.current = value))
    if (from === target) return
    if (wantsNoMotion()) return show(target)
    const startedAt = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, Math.max(0, (now - startedAt) / MOVE_MS))
      show(Math.round(from + (target - from) * share))
      if (share < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}
