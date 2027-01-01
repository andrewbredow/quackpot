// How tall the game is, and how much room it leaves at the bottom. Its own
// file, without any browser calls, so that the odd cases can be tested.

export type Measurements = {
  visible: number // visualViewport: what you can see, so without the keyboard
  layout: number // innerHeight: what the page has
  screen: number // the whole screen
  insetBottom: number // the strip with the iPhone's home bar
  insetTop: number // the strip with the clock
  isPortrait: boolean
  isIphoneApp: boolean // opened from an iPhone's or iPad's home screen
}

export type Fit = { height: number; safeBottom: number }

/**
 * Never taller than the phone says there is: a gap is ugly, but a button you
 * can't reach stops the game.
 *
 * Opened from the home screen, an iPhone sometimes reports less than the whole
 * screen. The page then ends above the home bar already, so it doesn't need to
 * leave that room a second time.
 */
export function fitScreen(measured: Measurements): Fit {
  const { visible, layout, screen, insetBottom, insetTop, isPortrait, isIphoneApp } = measured
  const height = Math.min(visible, layout)
  const shortfall = screen - layout
  // More than the strips at the top and bottom together makes no sense.
  const isBelievable = shortfall > 0 && shortfall <= insetTop + insetBottom + 2
  if (!isIphoneApp || !isPortrait || !isBelievable) return { height, safeBottom: insetBottom }
  return { height, safeBottom: Math.max(0, insetBottom - shortfall) }
}

export type KeyboardSigns = {
  isTyping: boolean // a field has the focus
  visible: number // visualViewport
  screen: number
  isTouchScreen: boolean
}

const ALWAYS_SHORT = 500
/** With the browser's own bars, a phone without a keyboard still shows over three quarters of its screen. */
const SHARE_LEFT = 0.7

/** Nothing says that there is a keyboard, except that a good part of the screen is gone. */
export function hasKeyboard({ isTyping, visible, screen, isTouchScreen }: KeyboardSigns): boolean {
  return isTyping && (visible < ALWAYS_SHORT || (isTouchScreen && visible < screen * SHARE_LEFT))
}
