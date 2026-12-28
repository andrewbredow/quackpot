import { useEffect } from 'react'
import { NORMAL_ROUNDS } from '../../shared/config.ts'
import type { Action, CategoryInfo, PlayerView, RoomView } from '../../shared/types.ts'
import { PhotosContext } from '../components/Avatar.tsx'
import { TopBar } from '../components/TopBar.tsx'
import { save } from '../storage.ts'
import { useRoom } from '../useRoom.ts'
import { AwardsScreen } from './AwardsScreen.tsx'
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

  useEffect(() => {
    if (goodbye === null) return
    save('room', null)
    onExit(goodbye || undefined)
  }, [goodbye])

  // Start each new screen at the top.
  const screenKey = room && `${room.phase} ${room.question?.text}`
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screenKey])

  const you = room?.players.find((player) => player.id === room.youId)
  if (!room || !you) return <MessageScreen text="Paddling over…" button="Back" onButton={() => onExit()} />

  function leave() {
    const isPlaying = room!.phase !== 'lobby' && room!.phase !== 'awards'
    if (!isPlaying || confirm('Leave the game? You will lose your score.')) send({ type: 'leave' })
  }

  const props: GameScreenProps = { room, you, isHost: room.hostId === you.id, endsAt, send }

  return (
    <PhotosContext value={photos}>
      <main className={room.isFinal ? 'screen quackpot' : 'screen'}>
        <TopBar title={titleFor(room)} onLeave={leave} />
        {!isConnected && <p className="banner">Connection lost. Reconnecting…</p>}
        {error && <p className="banner">{error}</p>}
        {renderPhase(props, categories)}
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

function titleFor(room: RoomView): string {
  if (room.phase === 'lobby') return `Room ${room.code}`
  if (room.phase === 'awards') return 'The awards'
  if (room.isFinal) return 'The Quackpot'
  return `Question ${room.roundNumber} of ${NORMAL_ROUNDS}`
}
