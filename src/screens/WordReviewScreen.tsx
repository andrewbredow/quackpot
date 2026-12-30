import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MOST_SHOWN, REACTIONS, type Reaction } from '../../shared/reactions.ts'
import type { PlayerView, Thumb, WordRowView } from '../../shared/types.ts'
import { Avatar } from '../components/Avatar.tsx'
import { Emoji } from '../components/Emoji.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { VoteFaces } from '../components/VoteFaces.tsx'
import { listNames } from '../labels.ts'
import { playReaction, quack } from '../sound.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

const MOST_DUCKS = 4

/** Everyone's answers in one category. Thumbs down throw out what doesn't fit, and the host can overrule them. */
export function WordReviewScreen({ room, isHost, send, reactions, react }: GameScreenProps) {
  const { letter, review, line } = room.words!
  const { number, count, category, rows, blankIds, isLookingBack } = review!
  const [openId, setOpenId] = useState<string | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const host = room.players.find((player) => player.id === room.hostId)
  const lookAt = (category: number | null) => send({ type: 'lookBack', category })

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

  const blank = findPlayers(room.players, blankIds)
  return (
    <>
      <div className="content word-review" ref={contentRef}>
        <div>
          <p className="category">
            {isLookingBack ? 'Back to' : 'Category'} {number} of {count}
            <span>Letter {letter}</span>
          </p>
          <h1>{category}</h1>
        </div>
        <Heckle line={line} />

        {rows.length > 0 && (
          <ul className="answers">
            {rows.map((row) => {
              const isYours = row.playerIds.includes(room.youId)
              // Heckles and the host's word are about what everyone is looking at.
              const canHeckle = room.settings.heckles && !isYours && !isLookingBack
              const canRule = isHost && !isLookingBack
              const hasThumbs = row.canVote && row.thumbs.up.length + row.thumbs.down.length > 0
              const canOpen = canHeckle || canRule || hasThumbs
              const isOpen = row.id === openId && canOpen
              const content = <RowContent row={row} players={room.players} youId={room.youId} letter={letter} counts={isLookingBack ? undefined : reactions.counts[row.id]} />
              return (
                <li key={row.id} className={`answer-row${isYours ? ' yours' : ''}${row.points === 0 ? ' out' : ''}`}>
                  {canOpen ? (
                    <button type="button" className="answer-button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : row.id)}>
                      {content}
                    </button>
                  ) : (
                    content
                  )}
                  {row.canVote && (
                    <Thumbs row={row} players={room.players} youId={room.youId} isYours={isYours} onChoose={(thumb) => send({ type: 'thumb', category: number, rowId: row.id, thumb })} />
                  )}
                  {isOpen && (
                    <RowActions>
                      {hasThumbs && <WhoGaveThumbs row={row} players={room.players} youId={room.youId} />}
                      {canRule && (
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
        {rows.some((row) => row.canVote) && number <= 2 && <p className="hint">Doesn’t fit? Thumbs down. You can change your thumb until the next round.</p>}
        {rows.length === 0 && <p className="big-text nobody">No answers at all</p>}
        {rows.length > 0 && blank.length > 0 && <p className="hint">Left blank by {listNames(blank, room.youId, 'you')}</p>}
      </div>

      <div className="bottom">
        {isLookingBack ? (
          <div className="review-buttons">
            {number > 1 && (
              <button type="button" className="button secondary" aria-label="Previous category" onClick={() => lookAt(number - 1)}>
                Back
              </button>
            )}
            <button type="button" className="button" onClick={() => lookAt(null)}>
              {room.phase === 'scores' ? 'To the scores' : 'Join the others'}
            </button>
          </div>
        ) : isHost ? (
          <div className="review-buttons">
            {number > 1 && (
              <button type="button" className="button secondary" aria-label="Previous category" onClick={() => send({ type: 'back' })}>
                Back
              </button>
            )}
            <button type="button" className="button" onClick={() => send({ type: 'next' })}>
              {number === count ? 'See the scores' : 'Next category'}
            </button>
          </div>
        ) : (
          <>
            <p className="bottom-note">{host?.name ?? 'The host'} goes on when you’re done arguing</p>
            {number > 1 && (
              <button type="button" className="link-button" onClick={() => lookAt(number - 1)}>
                Look back at an earlier one
              </button>
            )}
          </>
        )}
      </div>
    </>
  )
}

const findPlayers = (players: PlayerView[], ids: string[]) => ids.flatMap((id) => players.find((player) => player.id === id) ?? [])

const THUMBS = [
  { thumb: 'up', emoji: '👍', label: 'Thumbs up' },
  { thumb: 'down', emoji: '👎', label: 'Thumbs down' },
] as const

type ThumbsProps = { row: WordRowView; players: PlayerView[]; youId: string; isYours: boolean; onChoose: (thumb: Thumb | null) => void }

/** Two buttons with everyone's ducks on them. You can't judge your own answer, only see who did. */
function Thumbs({ row, players, youId, isYours, onChoose }: ThumbsProps) {
  return (
    <div className="thumbs" role="group" aria-label={`Your thumb for ${row.text}`}>
      {THUMBS.map(({ thumb, emoji, label }) => {
        const given = findPlayers(players, row.thumbs[thumb])
        const isChosen = row.thumbs[thumb].includes(youId)
        return (
          <button
            key={thumb}
            type="button"
            className={`thumb ${thumb}`}
            aria-pressed={isChosen}
            aria-label={given.length > 0 ? `${label}: ${listNames(given, youId)}` : label}
            disabled={isYours}
            onClick={() => onChoose(isChosen ? null : thumb)}
          >
            <Emoji>{emoji}</Emoji>
            <VoteFaces players={given} most={3} size={30} />
          </button>
        )
      })}
    </div>
  )
}

/** Everyone by name. The ducks on the buttons only show a few. */
function WhoGaveThumbs({ row, players, youId }: Pick<ThumbsProps, 'row' | 'players' | 'youId'>) {
  return THUMBS.filter(({ thumb }) => row.thumbs[thumb].length > 0).map(({ thumb, emoji }) => (
    <p key={thumb}>
      <Emoji>{emoji}</Emoji>{' '}
      {findPlayers(players, row.thumbs[thumb])
        .map((player) => (player.id === youId ? 'You' : player.name))
        .join(', ')}
    </p>
  ))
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
  const authors = findPlayers(players, row.playerIds)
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
      <Verdict row={row} players={players} youId={youId} letter={letter} />
    </>
  )
}

/** Why it doesn't count, or who is against it. */
function Verdict({ row, players, youId, letter }: Pick<RowProps, 'row' | 'players' | 'youId' | 'letter'>) {
  const text = verdictFor(row, listNames(findPlayers(players, row.thumbs.down), youId, 'you'), letter)
  return text && <span className="word-verdict">{text}</span>
}

function verdictFor({ byHost, points, reason, thumbs, needed }: WordRowView, against: string, letter: string): string | null {
  if (byHost) return points > 0 ? 'The host let it in' : 'The host said no'
  if (reason === 'same') return 'Same answer, no points'
  if (reason === 'letter') return `Doesn’t start with ${letter}`
  if (reason === 'repeat') return 'Already used on this list'
  if (reason === 'votedOut') return `Voted out by ${against}`
  return thumbs.down.length > 0 ? `${thumbs.down.length} of ${needed} thumbs down: ${against}` : null
}
