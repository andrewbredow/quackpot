// Keeps the screen exactly as tall as the part you can see.
//
// The page itself never scrolls: each screen fills the visible height, and long
// lists scroll inside it. That way the main button is always in view and the
// phone's address bar stays put. CSS can do most of this (100dvh), except that
// an iPhone's keyboard covers the page without telling CSS, and that an iPhone
// gets the height wrong when opened from the home screen (see appHeight.ts).

import { appHeight } from './appHeight.ts'
import { isIphoneApp } from './homeScreen.ts'

const KEYBOARD_HEIGHT_LIMIT = 500

export function trackVisibleHeight(): void {
  const viewport = window.visualViewport
  if (!viewport) return // old browser: 100dvh from the stylesheet will do

  function update() {
    if (viewport!.scale > 1.01) return // zoomed in with two fingers: leave it alone
    const root = document.documentElement
    const field = document.activeElement
    const isTyping = field instanceof HTMLInputElement && field.type !== 'file'
    const hasKeyboard = isTyping && viewport!.height < KEYBOARD_HEIGHT_LIMIT

    const height = appHeight({
      visible: viewport!.height,
      layout: window.innerHeight,
      screen: window.screen.height,
      safeTop: parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0, // from styles.css
      isPortrait: window.innerHeight > window.innerWidth,
      isIphoneApp: isIphoneApp(),
      isTyping: hasKeyboard,
    })
    root.style.setProperty('--visible-height', `${height}px`)
    root.classList.toggle('fills-screen', height > window.innerHeight)
    root.classList.toggle('keyboard-open', hasKeyboard)
    // An iPhone also pushes the page up to show the field. It already fits.
    window.scrollTo(0, 0)
    if (hasKeyboard) field.scrollIntoView({ block: 'nearest' })
  }

  viewport.addEventListener('resize', update)
  window.addEventListener('resize', update)
  window.addEventListener('pageshow', update)
  document.addEventListener('focusin', update)
  document.addEventListener('focusout', () => setTimeout(update, 0)) // once the focus has moved
  update()
}
