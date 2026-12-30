import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MOST_SHOWN, REACTIONS, type Reaction } from '../../shared/reactions.ts'
import type { PlayerView, WordRowView } from '../../shared/types.ts'
import { Avatar } from '../components/Avatar.tsx'
import { Emoji } from '../components/Emoji.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { listNames } from '../labels.ts'
import { playReaction, quack } from '../sound.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

const MOST_DUCKS = 4

/** Everyone's answers in one category. The players throw out what doesn't fit, and the host has the last word. */
export function WordReviewScreen({ room, isHost, send, reactions, react }: GameScreenProps) {
  const { letter, review, line } = room.words!
  const { number, count, category, rows, blankIds } = review!
  const [openId, setOpenId] = useState<string | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const host = room.players.find((player) => player.id === room.hostId)
  const isLast = number === count

  useEffect(() => {
    setOpenId(null)
    contentRef.current!.scrollTop = 0
  }, [number])

  // A quack when the others throw out your answer.
  const isYourAnswerOut = rows.some((row) => row.reason === 'votedOut' && row.playerIds.includes(room.youId))
  useEffect(() => {
    if (isYourAnswerOut) quack()
  }, [isYourAnswerOut])

  function heckle(row: WordRowView, reaction: Reaction) {
    const isTakingBack = reactions.yours[row.id] === reaction
    if (!isTakingBack) playReaction(reaction, room.players.find((player) => player.id === row.id)?.duck ?? 0)
    react(row.id, isTakingBack ? null : reaction)
  }

  const blank = blankIds.flatMap((id) => room.players.find((player) => player.id === id) ?? [])
  return (
    <>
      <div className="content word-review" ref={contentRef}>
        <div>
          <p className="category">
            Category {number} of {count}
            <span>Letter {letter}</span>
          </p>
          <h1>{category}</h1>
        </div>
        <Heckle line={line} />

        {rows.length > 0 && (
          <ul className="answers">
            {rows.map((row) => {
              const isYours = row.playerIds.includes(room.youId)
              const canHeckle = room.settings.heckles && !isYours
              const className = `answer-row${isYours ? ' yours' : ''}${row.points === 0 ? ' out' : ''}`
              const content = <RowContent row={row} players={room.players} youId={room.youId} letter={letter} counts={reactions.counts[row.id]} />
              if (!row.canVote && !canHeckle && !isHost) {
                return (
                  <li key={row.id} className={className}>
                    {content}
                  </li>
                )
              }
              const isOpen = row.id === openId
              return (
                <li key={row.id} className={className}>
                  <button type="button" className="answer-button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : row.id)}>
                    {content}
                  </button>
                  {isOpen && (
                    <RowActions>
                      {row.canVote && (
                        <button type="button" className="button small" onClick={() => send({ type: 'voteOut', rowId: row.id, isOut: !row.youVoted })}>
                          {row.youVoted ? 'Take back my vote' : 'Vote it out'}
                        </button>
                      )}
                      {isHost && (
                        <button type="button" className="button secondary small" onClick={() => send({ type: 'rule', rowId: row.id, counts: row.points === 0 })}>
                          {row.points === 0 ? 'Host: count it' : 'Host: don’t count it'}
                        </button>
                      )}
                      {canHeckle && (
                        <div className="heckle-buttons" role="group" aria-label="Heckle this answer">
                          {REACTIONS.map(({ id, emoji, label }) => (
                            <button key={id} type="button" aria-pressed={id === reactions.yours[row.id]} onClick={() => heckle(row, id)}>
                              <Emoji>{emoji}</Emoji>
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </RowActions>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {rows.some((row) => row.canVote) && number <= 2 && <p className="hint">Doesn’t fit? Tap an answer to vote it out. Nobody sees who did.</p>}
        {rows.length === 0 && <p className="big-text nobody">No answers at all</p>}
        {rows.length > 0 && blank.length > 0 && <p className="hint">Left blank by {listNames(blank, room.youId, 'you')}</p>}
      </div>

      <div className="bottom">
        {isHost ? (
          <div className="review-buttons">
            {number > 1 && (
              <button type="button" className="button secondary" aria-label="Previous category" onClick={() => send({ type: 'back' })}>
                Back
              </button>
            )}
            <button type="button" className="button" onClick={() => send({ type: 'next' })}>
              {isLast ? 'See the scores' : 'Next category'}
            </button>
          </div>
        ) : (
          <p className="bottom-note">{host?.name ?? 'The host'} goes on when you’re done arguing</p>
        )}
      </div>
    </>
  )
}

function RowActions({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // They may open below the visible part of the list.
  useEffect(() => {
    ref.current!.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <div className="row-actions" ref={ref}>
      {children}
    </div>
  )
}

type RowProps = { row: WordRowView; players: PlayerView[]; youId: string; letter: string; counts?: number[] }

function RowContent({ row, players, youId, letter, counts }: RowProps) {
  const authors = row.playerIds.flatMap((id) => players.find((player) => player.id === id) ?? [])
  const hidden = authors.length - MOST_DUCKS
  return (
    <>
      <span className="answer-line">
        <span className="answer-words">{row.text}</span>
        <span className={row.points > 0 ? 'word-points' : 'word-points none'}>{row.points > 0 ? `+${row.points}` : '0'}</span>
      </span>
      <span className="answer-line">
        <span className="answer-ducks" aria-hidden="true">
          {authors.slice(0, MOST_DUCKS).map((player) => (
            <Avatar key={player.id} player={player} size={30} />
          ))}
          {hidden > 0 && <span>+{hidden}</span>}
        </span>
        <span className="answer-names">{listNames(authors, youId)}</span>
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
      <Verdict row={row} letter={letter} />
    </>
  )
}

/** Why it doesn't count, or how close it is to being thrown out. */
function Verdict({ row, letter }: { row: WordRowView; letter: string }) {
  const votes = row.votes > 0 && !row.byHost && row.reason !== 'votedOut' ? `${row.votes} of ${row.needed} votes to throw it out` : null
  const reason = row.byHost
    ? row.points > 0
      ? 'The host let it in'
      : 'The host said no'
    : row.reason === 'same'
      ? 'Same answer, no points'
      : row.reason === 'letter'
        ? `Doesn’t start with ${letter}`
        : row.reason === 'repeat'
          ? 'Already used on this list'
          : row.reason === 'votedOut'
            ? 'Voted out'
            : null
  const text = reason ?? votes
  return text && <span className="word-verdict">{text}</span>
}
