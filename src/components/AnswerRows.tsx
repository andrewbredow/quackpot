import { useEffect, useRef, useState } from 'react'
import { MOST_SHOWN, REACTIONS, type Reaction } from '../../shared/reactions.ts'
import type { AnswerRow, PlayerView, RoomView } from '../../shared/types.ts'
import { playReaction } from '../sound.ts'
import type { Reactions, RoomConnection } from '../useRoom.ts'
import { Avatar } from './Avatar.tsx'
import { Emoji } from './Emoji.tsx'

const MOST_DUCKS = 4

type Props = { room: RoomView; reactions: Reactions; react: RoomConnection['react'] }

/**
 * What everyone answered: yours first, new ones at the bottom so that nothing
 * moves. Tapping someone else's opens four ways to heckle it.
 */
export function AnswerRows({ room, reactions, react }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const rows = room.answers ?? []
  const isYours = (row: AnswerRow) => row.playerIds.includes(room.youId)
  const inOrder = [...rows.filter(isYours), ...rows.filter((row) => !isYours(row))]

  function heckle(row: AnswerRow, reaction: Reaction) {
    const isTakingBack = reactions.yours[row.id] === reaction
    if (!isTakingBack) playReaction(reaction, room.players.find((player) => player.id === row.id)?.duck ?? 0)
    react(row.id, isTakingBack ? null : reaction)
  }

  return (
    <ul className="answers">
      {inOrder.map((row) => {
        const content = <AnswerRowContent row={row} room={room} counts={reactions.counts[row.id]} />
        if (isYours(row) || !room.settings.heckles) {
          return (
            <li key={row.id} className={isYours(row) ? 'answer-row yours' : 'answer-row'}>
              {content}
            </li>
          )
        }
        const isOpen = row.id === openId
        return (
          <li key={row.id} className="answer-row">
            <button type="button" className="answer-button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : row.id)}>
              {content}
            </button>
            {isOpen && <HeckleButtons chosen={reactions.yours[row.id]} onChoose={(reaction) => heckle(row, reaction)} />}
          </li>
        )
      })}
    </ul>
  )
}

function HeckleButtons({ chosen, onChoose }: { chosen?: Reaction; onChoose: (reaction: Reaction) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // They may open below the visible part of the list.
  useEffect(() => {
    ref.current!.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <div className="heckle-buttons" role="group" aria-label="Heckle this answer" ref={ref}>
      {REACTIONS.map(({ id, emoji, label }) => (
        <button key={id} type="button" aria-pressed={id === chosen} onClick={() => onChoose(id)}>
          <Emoji>{emoji}</Emoji>
          {label}
        </button>
      ))}
    </div>
  )
}

function AnswerRowContent({ row, room, counts }: { row: AnswerRow; room: RoomView; counts?: number[] }) {
  const players = row.playerIds.flatMap((id) => room.players.find((player) => player.id === id) ?? [])
  const hidden = players.length - MOST_DUCKS
  return (
    <>
      <span className="answer-line">
        <span className="answer-words">{row.text}</span>
        <span className="answer-ducks" aria-hidden="true">
          {players.slice(0, MOST_DUCKS).map((player) => (
            <Avatar key={player.id} player={player} size={30} />
          ))}
          {hidden > 0 && <span>+{hidden}</span>}
        </span>
      </span>
      <span className="answer-line">
        <span className="answer-names">{listNames(players, room.youId)}</span>
        <span className="answer-counts">
          {REACTIONS.map(({ id, emoji, label }, index) =>
            counts?.[index] ? (
              <span key={id}>
                <Emoji>{emoji}</Emoji>
                <span className="visually-hidden">{label} </span>
                {counts[index] === MOST_SHOWN ? `${MOST_SHOWN}+` : counts[index]}
              </span>
            ) : null,
          )}
        </span>
      </span>
    </>
  )
}

/** "You, Nana and Priya", or "You, Nana and 5 more". */
function listNames(players: PlayerView[], youId: string): string {
  const names = players.filter((player) => player.id !== youId).map((player) => player.name)
  if (names.length < players.length) names.unshift('You')
  if (names.length === 1) return names[0]
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}
