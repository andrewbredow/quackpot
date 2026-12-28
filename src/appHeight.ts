// How tall the game should be. Its own file, without any browser calls, so
// that the odd case below can be tested.

export type Measurements = {
  visible: number // what you can see, without the keyboard (visualViewport)
  layout: number // what the page thinks it has (innerHeight)
  screen: number // the whole screen
  safeTop: number // the strip with the clock, where the page runs underneath
  isPortrait: boolean
  isIphoneApp: boolean // opened from an iPhone's or iPad's home screen
  isTyping: boolean
}

/**
 * Normally just the visible part. But opened from the home screen, an iPhone
 * lets the page start under the clock and then takes the height of that strip
 * off anyway. The page ends too early and leaves an empty band at the bottom.
 * We recognize that by the missing part being as tall as the strip.
 */
export function appHeight({ visible, layout, screen, safeTop, isPortrait, isIphoneApp, isTyping }: Measurements): number {
  if (!isIphoneApp || !isPortrait || isTyping || safeTop === 0) return visible
  const missing = screen - Math.max(visible, layout)
  const isTheStrip = Math.abs(missing - safeTop) <= 2
  return isTheStrip ? screen : visible
}
