// Keeps the screen exactly as tall as the part you can see.
//
// The page itself never scrolls: each screen fills the visible height, and long
// lists scroll inside it. That way the main button is always in view and the
// phone's address bar stays put. CSS can do most of this (100dvh), except that
// an iPhone's keyboard covers the page without telling CSS, and that an iPhone
// changes its mind when opened from the home screen (see fitScreen.ts).
//
// Safari also slides the whole page up when a field gets the focus less than 50
// points above the keyboard, without telling the page's layout. The top of the
// screen is then gone, and below the list there is nothing. So fields go to the
// middle of their list, where Safari leaves them alone, and if it slides the page
// anyway, the screen moves along.

import { fitScreen, hasKeyboard } from './fitScreen.ts'
import { isIphoneApp } from './homeScreen.ts'

// An iPhone can correct its height a moment after opening, without an event.
const MEASURE_AGAIN_MS = [50, 300, 1000, 2500]
/** Safari's slide takes about this long. */
const SLIDE_MS = 400

export function trackVisibleHeight(): void {
  const viewport = window.visualViewport
  if (!viewport) return // old browser: 100dvh from the stylesheet will do

  let slideTimer = 0
  /** Keeps the screen on the part you can see, and then asks Safari to slide back. */
  function followSlide() {
    // Some iPhones go on reporting a slide when the keyboard has gone. There is no room for one then.
    const room = Math.max(0, window.innerHeight - viewport!.height)
    const top = viewport!.scale > 1.01 ? 0 : Math.min(room, Math.max(0, viewport!.offsetTop))
    document.documentElement.style.setProperty('--visible-top', `${top}px`)
    clearTimeout(slideTimer)
    if (top > 0) slideTimer = window.setTimeout(() => window.scrollTo(0, 0), SLIDE_MS)
  }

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
    const isKeyboardOpen = hasKeyboard({ isTyping, visible: viewport!.height, screen: window.screen.height, isTouchScreen: matchMedia('(pointer: coarse)').matches })
    root.classList.toggle('keyboard-open', isKeyboardOpen)
    // An iPhone also pushes the page up to show the field. It already fits.
    window.scrollTo(0, 0)
    followSlide()
    if (isKeyboardOpen) field!.scrollIntoView({ block: 'center' })
  }
  function updateNowAndLater() {
    update()
    for (const delay of MEASURE_AGAIN_MS) setTimeout(update, delay)
  }

  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', followSlide)
  window.addEventListener('resize', update)
  window.addEventListener('orientationchange', updateNowAndLater)
  window.addEventListener('pageshow', updateNowAndLater)
  document.addEventListener('visibilitychange', updateNowAndLater)
  document.addEventListener('focusin', update)
  document.addEventListener('focusout', () => setTimeout(update, 0)) // once the focus has moved
  updateNowAndLater()
}
