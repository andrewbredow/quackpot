import { useContext, useState } from 'react'
import { MAX_PLAYERS } from '../../shared/config.ts'
import { GAMES } from '../../shared/games.ts'
import type { AppInfo, PlayerView } from '../../shared/types.ts'
import { PhotosContext } from '../components/Avatar.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { Heckle } from '../components/Heckle.tsx'
import { HelperSetting, YourHelpers } from '../components/HelperSetting.tsx'
import { HomeScreenTip } from '../components/HomeScreenTip.tsx'
import { InviteCard } from '../components/InviteCard.tsx'
import { LookDialog } from '../components/LookDialog.tsx'
import { PlayerGrid } from '../components/PlayerGrid.tsx'
import { QrCode } from '../components/QrCode.tsx'
import { ScreenInfo } from '../components/ScreenInfo.tsx'
import { SettingsForm } from '../components/SettingsForm.tsx'
import { WordRules, WordSettingsForm } from '../components/WordSettingsForm.tsx'
import { canGoFullScreen, goFullScreen } from '../fullScreen.ts'
import { describeSettings } from '../labels.ts'
import { loadDuck } from '../storage.ts'
import type { GameScreenProps } from './RoomScreen.tsx'

function joinLink(code: string): string {
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  const host = isLocal && __NETWORK_ADDRESS__ ? `${__NETWORK_ADDRESS__}:${location.port}` : location.host
  return `${location.protocol}//${host}/join/${code}`
}

export function LobbyScreen({ room, you, isHost, send, changeLook, info }: GameScreenProps & { info: AppInfo }) {
  const link = joinLink(room.code)
  const [removing, setRemoving] = useState<PlayerView | null>(null)
  const yourPhoto = useContext(PhotosContext)[you.id]
  // Someone was faster with the duck this phone asked for.
  const chosenDuck = loadDuck()
  const gotAnotherDuck = chosenDuck !== null && chosenDuck !== you.duck && !you.hasPhoto
  const [isChangingLook, setIsChangingLook] = useState(false)
  const host = room.players.find((player) => player.id === room.hostId)

  return (
    <>
      <div className="content">
        <InviteCard code={room.code} startsOpen={room.gamesStarted === 0}>
          <div className="invite-details">
            <p>Point a phone camera at the square to join.</p>
            <QrCode text={link} />
            <ShareButton link={link} />
          </div>
        </InviteCard>

        <FullScreenButton />
        <HomeScreenTip canExplain={false} />

        <section>
          <p className="lobby-game">{GAMES[room.game].name}</p>
          <h2>
            {room.players.length} of {MAX_PLAYERS} ducks in the pond
          </h2>
          <button type="button" className="button secondary small change-look" onClick={() => setIsChangingLook(true)}>
            Change your look
          </button>
          {gotAnotherDuck && <p className="lobby-line">Someone already had your duck, so you got this one.</p>}
          {room.yourHelpers && <YourHelpers room={room} />}
          <PlayerGrid players={room.players} hostId={room.hostId} youId={room.youId} onTapYou={() => setIsChangingLook(true)}>
            {(player) =>
              isHost &&
              player.id !== room.youId && (
                <button type="button" className="link-button" onClick={() => setRemoving(player)} aria-label={`Remove ${player.name}`}>
                  Remove
                </button>
              )
            }
          </PlayerGrid>
          <Heckle line={room.heckle} />
        </section>

        {room.game === 'words' && <WordRules />}
        {isHost && room.game === 'words' ? (
          <WordSettingsForm settings={room.settings} onChange={(settings) => send({ type: 'settings', settings })} />
        ) : isHost ? (
          <SettingsForm
            settings={room.settings}
            questionCount={room.questionCount}
            categories={info.categories}
            onChange={(settings) => send({ type: 'settings', settings })}
          >
            <HelperSetting room={room} send={send} />
          </SettingsForm>
        ) : (
          <section className="panel">
            <h2>This game</h2>
            <ul className="plain-list">
              {describeSettings(room.game, room.settings).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}
        <ScreenInfo />
      </div>

      <div className="bottom">
        {isHost ? (
          <button type="button" className="button" onClick={() => send({ type: 'start' })}>
            Start the game
          </button>
        ) : (
          <p className="bottom-note">Waiting for {host?.name ?? 'the host'} to start</p>
        )}
      </div>

      {isChangingLook && (
        <LookDialog
          start={{ duck: you.duck, photo: (you.hasPhoto && yourPhoto) || null }}
          taken={room.players.filter((player) => player.id !== you.id).map((player) => player.duck)}
          onChange={changeLook}
          onClose={() => setIsChangingLook(false)}
        />
      )}

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          text="They can come back with the room code."
          confirmLabel="Remove"
          cancelLabel="Keep"
          onConfirm={() => {
            send({ type: 'remove', playerId: removing.id })
            setRemoving(null)
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  )
}

/** Only on phones that can hide the address bar this way, so not on an iPhone. */
function FullScreenButton() {
  const [isShown, setIsShown] = useState(canGoFullScreen)
  if (!isShown) return null

  async function tap() {
    await goFullScreen()
    setIsShown(false) // it worked, or the phone refused and asking again won't help
  }
  return (
    <button type="button" className="button secondary small" onClick={tap}>
      Full screen
    </button>
  )
}

function ShareButton({ link }: { link: string }) {
  const [isCopied, setIsCopied] = useState(false)

  async function share() {
    // Phones have a share menu, but only on https pages. On a home network
    // (plain http) we copy the link the old-fashioned way.
    if (navigator.share) {
      await navigator.share({ title: 'Quackpot', text: 'Come play Quackpot!', url: link }).catch(() => {}) // closed the menu
      return
    }
    setIsCopied(copyText(link))
  }

  return (
    <div className="share">
      <p className="link-text">{link.replace(/^https?:\/\//, '')}</p>
      <button type="button" className="button teal small" onClick={share}>
        {isCopied ? 'Copied!' : 'Share the link'}
      </button>
    </div>
  )
}

function copyText(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  document.body.append(field)
  field.select()
  const isCopied = document.execCommand('copy')
  field.remove()
  return isCopied
}
