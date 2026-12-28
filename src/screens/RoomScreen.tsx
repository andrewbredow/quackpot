import { useEffect, useState } from 'react'
import { AUTO_NEXT_WARNING_SECONDS, FINAL_WAGER_SECONDS, NORMAL_ROUNDS, VOTE_SECONDS } from '../../shared/config.ts'
import type { Action, CategoryInfo, PlayerView, RoomView } from '../../shared/types.ts'
import { PhotosContext } from '../components/Avatar.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { Countdown, useSecondsLeft } from '../components/Countdown.tsx'
import { HostNotice } from '../components/HostNotice.tsx'
import { SkippedBanner } from '../components/SkippedBanner.tsx'
import { TopBar } from '../components/TopBar.tsx'
import { save } from '../storage.ts'
import { useRoom } from '../useRoom.ts'
import { AwardsScreen } from './AwardsScreen.tsx'
import { CalculatingScreen } from './CalculatingScreen.tsx'
import { FinalWagerScreen } from './FinalWagerScreen.tsx'
import { LobbyScreen } from './LobbyScreen.tsx'
import { MessageScreen } from './MessageScreen.tsx'
import { QuestionScreen } from './QuestionScreen.tsx'
import { RevealScreen } from './RevealScreen.tsx'
import { VoteScreen } from './VoteScreen.tsx'

/** What every screen inside a room gets. */
export type GameScreenProps = {
  room: RoomView
  you: PlayerView
  isHost: boolean
  endsAt: number | null
  send: (action: Action) => void
}

type Props = { code: string; categories: CategoryInfo[]; onExit: (message?: string) => void }

export function RoomScreen({ code, categories, onExit }: Props) {
  const { room, endsAt, photos, isConnected, goodbye, error, send } = useRoom(code)
  const secondsLeft = useSecondsLeft(endsAt)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    if (goodbye === null) return
    save('room', null)
    onExit(goodbye || undefined)
  }, [goodbye])

  const you = room?.players.find((player) => player.id === room.youId)
  if (!room || !you) return <MessageScreen text="Paddling over…" button="Back" onButton={() => onExit()} />

  const props: GameScreenProps = { room, you, isHost: room.hostId === you.id, endsAt, send }

  return (
    <PhotosContext value={photos}>
      <main className={room.isFinal ? 'screen quackpot' : 'screen'}>
        {room.phase === 'question' && room.heckle && <SkippedBanner key={`skipped before ${room.question!.text}`} line={room.heckle} />}
        <TopBar title={titleFor(room, secondsLeft)} onLeave={() => setIsLeaving(true)} />
        {!isConnected && <p className="banner">Connection lost. Reconnecting…</p>}
        {error && <p className="banner">{error}</p>}
        <HostNotice room={room} />
        {(room.phase === 'question' || room.phase === 'vote' || room.phase === 'finalWager') && (
          <Countdown secondsLeft={secondsLeft} total={countdownSeconds(room)} />
        )}
        {renderPhase(props, categories)}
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

function renderPhase(props: GameScreenProps, categories: CategoryInfo[]) {
  switch (props.room.phase) {
    case 'lobby':
      return <LobbyScreen {...props} categories={categories} />
    case 'question':
      // A new key makes React start fresh, so the last answer isn't still typed in.
      return <QuestionScreen key={props.room.question!.text} {...props} />
    case 'calculating':
      return <CalculatingScreen {...props} />
    case 'reveal':
      return <RevealScreen {...props} />
    case 'vote':
      return <VoteScreen {...props} />
    case 'finalWager':
      return <FinalWagerScreen {...props} />
    case 'awards':
      return <AwardsScreen {...props} categories={categories} />
  }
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

function titleFor(room: RoomView, secondsLeft: number | null): string {
  // The host is taking their time: warn everyone that the game goes on.
  if (room.phase === 'reveal' && secondsLeft !== null && secondsLeft <= AUTO_NEXT_WARNING_SECONDS) {
    return `Going on in ${secondsLeft}`
  }
  if (room.phase === 'lobby') return `Room ${room.code}`
  if (room.phase === 'awards') return 'The awards'
  if (room.isFinal) return 'The Quackpot'
  return `Question ${room.roundNumber} of ${NORMAL_ROUNDS}`
}
