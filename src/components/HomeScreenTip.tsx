import { useSyncExternalStore } from 'react'
import { addToHomeScreen, dismissHomeScreenTip, homeScreenSuggestion, onHomeScreenChange } from '../homeScreen.ts'

/**
 * Suggests the home screen icon, until it's there or the player has seen this.
 * `canExplain`: also show the steps for an iPhone. Not in the lobby, because
 * the icon opens as a new visitor there, who would have to join again.
 */
export function HomeScreenTip({ canExplain }: { canExplain: boolean }) {
  const suggestion = useSyncExternalStore(onHomeScreenChange, homeScreenSuggestion)

  if (suggestion === 'button') {
    return (
      <aside className="panel tip">
        <button type="button" className="button secondary small" onClick={addToHomeScreen}>
          Add to home screen
        </button>
        <button type="button" className="link-button" onClick={dismissHomeScreenTip}>
          No thanks
        </button>
      </aside>
    )
  }
  if (suggestion === 'steps' && canExplain) {
    return (
      <aside className="panel tip steps">
        <p>
          <strong>Lose the address bar:</strong> tap Share, then “Add to Home Screen”, and open Quackpot from there.
          It asks for your name and any access code once more.
        </p>
        <button type="button" className="link-button" onClick={dismissHomeScreenTip}>
          Got it
        </button>
      </aside>
    )
  }
  return null
}
