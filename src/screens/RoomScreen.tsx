import { useEffect, useRef, useState } from 'react'
import { FINAL_WAGER_SECONDS, VOTE_SECONDS } from '../../shared/config.ts'
import type { Action, AppInfo, Phase, PlayerView, RoomView } from '../../shared/types.ts'
import { PhotosContext } from '../components/Avatar.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { CopiedNotice } from '../components/CopiedNotice.tsx'
import { Countdown } from '../components/Countdown.tsx'
import { HostNotice } from '../components/HostNotice.tsx'
import { SkippedBanner } from '../components/SkippedBanner.tsx'
import { TopBar } from '../components/TopBar.tsx'
import { refreshNow, setSafeToRefresh } from '../refresh.ts'
import { save } from '../storage.ts'
import { useRoom, type Reactions, type RoomConnection } from '../useRoom.ts'
import { AwardsScreen } from './AwardsScreen.tsx'
import { FinalIntroScreen } from './FinalIntroScreen.tsx'
import { FinalWagerScreen } from './FinalWagerScreen.tsx'
import { GetReadyScreen } from './GetReadyScreen.tsx'
import { LobbyScreen } from './LobbyScreen.tsx'
import { MessageScreen } from './MessageScreen.tsx'
import { LetterScreen } from './LetterScreen.tsx'
import { QuestionScreen } from './QuestionScreen.tsx'
import { RevealScreen } from './RevealScreen.tsx'
import { VoteScreen } from './VoteScreen.tsx'
import { WordReviewScreen } from './WordReviewScreen.tsx'
import { WordScoresScreen } from './WordScoresScreen.tsx'
import { WritingScreen } from './WritingScreen.tsx'

/** What every screen inside a room gets. */
export type GameScreenProps = {
  room: RoomView
  you: PlayerView
  isHost: boolean
  endsAt: number | null
  send: (action: Action) => void
  reactions: Reactions
  react: RoomConnection['react']
  changeLook: RoomConnection['changeLook']
}

/** These have none, or show it in their own way. */
const HAVE_NO_TIMER: Phase[] = ['reveal', 'countdown', 'finalIntro', 'letter', 'writing', 'review', 'scores']

type Props = { code: string; info: AppInfo; onExit: (message?: string) => void }

export function RoomScreen({ code, info, onExit }: Props) {
  const { room, endsAt, photos, isConnected, goodbye, error, reactions, send, react, changeLook } = useRoom(code)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    if (goodbye === null) return
    save('room', null)
    onExit(goodbye || undefined)
  }, [goodbye])

  // Did this phone see the question end? If not, like after a reload, the results
  // aren't news and don't move.
  const phase = room?.phase
  const lastPhase = useRef(phase)
  const sawItEnd = useRef(false)
  if (phase !== lastPhase.current) {
    sawItEnd.current = (phase === 'reveal' && lastPhase.current === 'calculating') || (phase === 'scores' && lastPhase.current === 'review')
    lastPhase.current = phase
  }

  // A reload brings you back to the same place, but not to a half typed answer.
  useEffect(() => {
    setSafeToRefresh(phase === 'lobby' || phase === 'awards')
    return () => setSafeToRefresh(false)
  }, [phase])

  const you = room?.players.find((player) => player.id === room.youId)
  if (!room || !you) return <MessageScreen text="Paddling over…" button="Back" onButton={() => onExit()} />

  const props: GameScreenProps = { room, you, isHost: room.hostId === you.id, endsAt, send, reactions, react, changeLook }

  return (
    <PhotosContext value={photos}>
      <main className={room.isFinal ? 'screen quackpot' : 'screen'}>
        {room.phase === 'question' && room.heckle && <SkippedBanner key={`skipped before ${room.question!.text}`} line={room.heckle} />}
        {room.copiedLines.length > 0 && <CopiedNotice key={`copied ${room.roundNumber}`} lines={room.copiedLines} />}
        <TopBar title={titleFor(room)} onLeave={() => setIsLeaving(true)} />
        {!isConnected && <p className="banner">Connection lost. Reconnecting…</p>}
        {error && <p className="banner">{error}</p>}
        <HostNotice room={room} />
        {!HAVE_NO_TIMER.includes(room.phase) && <Countdown endsAt={endsAt} total={countdownSeconds(room)} isOver={room.phase === 'calculating'} />}
        {renderPhase(props, info, sawItEnd.current)}
        {isLeaving && (
          <ConfirmDialog
            {...leaveWarning(room)}
            cancelLabel="Stay"
            onConfirm={() => {
              setIsLeaving(false)
              send({ type: 'leave' })
            }}
            onCancel={() => setIsLeaving(false)}
          />
        )}
      </main>
    </PhotosContext>
  )
}

function renderPhase(props: GameScreenProps, info: AppInfo, isNewResult: boolean) {
  switch (props.room.phase) {
    case 'lobby':
      return <LobbyScreen {...props} info={info} />
    case 'countdown':
      return <GetReadyScreen {...props} />
    case 'question':
    case 'calculating': // the same screen, so that nothing moves
      // A new key makes React start fresh, so the last answer isn't still typed in.
      return <QuestionScreen key={props.room.question!.text} {...props} />
    case 'reveal':
      return <RevealScreen {...props} isNewResult={isNewResult} />
    case 'finalIntro':
      return <FinalIntroScreen {...props} />
    case 'vote':
      return <VoteScreen {...props} />
    case 'finalWager':
      return <FinalWagerScreen {...props} />
    case 'awards':
      return <AwardsScreen {...props} categories={info.categories} />
    case 'letter':
      return <LetterScreen key={props.room.roundNumber} {...props} />
    case 'writing':
      return <WritingScreen key={props.room.roundNumber} {...props} />
    case 'review':
      return <WordReviewScreen {...props} />
    case 'scores':
      // Someone may be looking back at the answers.
      return props.room.words?.review ? <WordReviewScreen {...props} /> : <WordScoresScreen {...props} isNewResult={isNewResult} />
    default:
      return <UnknownScreen />
  }
}

/** The server is ahead of this version of the game. */
function UnknownScreen() {
  useEffect(refreshNow, [])
  return <div className="content" />
}

function countdownSeconds(room: RoomView): number {
  if (room.phase === 'vote') return VOTE_SECONDS
  if (room.phase === 'finalWager') return FINAL_WAGER_SECONDS
  return room.settings.answerSeconds
}

/** What leaving means depends on who you are. */
function leaveWarning(room: RoomView) {
  const isPlaying = room.phase !== 'lobby' && room.phase !== 'awards'
  const what = isPlaying ? 'game' : 'room'
  const title = `Leave the ${what}?`
  const confirmLabel = `Leave the ${what}`
  const yourLoss = isPlaying ? ' You will lose your score.' : ''

  if (room.players.length === 1) {
    return { title, confirmLabel, text: 'You are the last one here, so the room will close.' }
  }
  if (room.hostId === room.youId) {
    const rest = isPlaying ? 'the game carries on' : 'the others can carry on'
    return { title, confirmLabel, text: `Another player becomes the host and ${rest}.${yourLoss}` }
  }
  return { title, confirmLabel, text: isPlaying ? 'You will lose your score. The others play on.' : 'You can come back with the room code.' }
}

function titleFor(room: RoomView): string {
  if (room.phase === 'lobby') return `Room ${room.code}`
  if (room.phase === 'countdown' || room.phase === 'finalIntro') return '' // the screen says it, much bigger
  if (room.phase === 'awards') return 'The awards'
  if (room.game === 'words') return room.settings.words.rounds === 1 ? 'One round' : `Round ${room.roundNumber} of ${room.settings.words.rounds}`
  if (room.isFinal) return 'The Quackpot'
  return `Question ${room.roundNumber} of ${room.settings.rounds}`
}
