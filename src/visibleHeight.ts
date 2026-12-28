// Keeps the screen exactly as tall as the part you can see.
//
// The page itself never scrolls: each screen fills the visible height, and long
// lists scroll inside it. That way the main button is always in view and the
// phone's address bar stays put. CSS can do most of this (100dvh), except that
// an iPhone's keyboard covers the page without telling CSS, and that an iPhone
// changes its mind when opened from the home screen (see fitScreen.ts).

import { fitScreen } from './fitScreen.ts'
import { isIphoneApp } from './homeScreen.ts'

const KEYBOARD_HEIGHT_LIMIT = 500
// An iPhone can correct its height a moment after opening, without an event.
const MEASURE_AGAIN_MS = [50, 300, 1000, 2500]

export function trackVisibleHeight(): void {
  const viewport = window.visualViewport
  if (!viewport) return // old browser: 100dvh from the stylesheet will do

  function update() {
    if (viewport!.scale > 1.01) return // zoomed in with two fingers: leave it alone
    const root = document.documentElement
    const styles = getComputedStyle(root)
    const { height, safeBottom } = fitScreen({
      visible: viewport!.height,
      layout: window.innerHeight,
      screen: window.screen.height,
      // Set in styles.css from the browser's own numbers.
      insetTop: parseFloat(styles.getPropertyValue('--inset-top')) || 0,
      insetBottom: parseFloat(styles.getPropertyValue('--inset-bottom')) || 0,
      isPortrait: window.innerHeight > window.innerWidth,
      isIphoneApp: isIphoneApp(),
    })
    root.style.setProperty('--visible-height', `${height}px`)
    root.style.setProperty('--safe-bottom', `${safeBottom}px`)

    const field = document.activeElement
    const isTyping = field instanceof HTMLInputElement && field.type !== 'file'
    const hasKeyboard = isTyping && viewport!.height < KEYBOARD_HEIGHT_LIMIT
    root.classList.toggle('keyboard-open', hasKeyboard)
    // An iPhone also pushes the page up to show the field. It already fits.
    window.scrollTo(0, 0)
    if (hasKeyboard) field.scrollIntoView({ block: 'nearest' })
  }
  function updateNowAndLater() {
    update()
    for (const delay of MEASURE_AGAIN_MS) setTimeout(update, delay)
  }

  viewport.addEventListener('resize', update)
  window.addEventListener('resize', update)
  window.addEventListener('orientationchange', updateNowAndLater)
  window.addEventListener('pageshow', updateNowAndLater)
  document.addEventListener('visibilitychange', updateNowAndLater)
  document.addEventListener('focusin', update)
  document.addEventListener('focusout', () => setTimeout(update, 0)) // once the focus has moved
  updateNowAndLater()
}
