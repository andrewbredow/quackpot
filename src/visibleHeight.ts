// Keeps the screen exactly as tall as the part you can see.
//
// The page itself never scrolls: each screen fills the visible height, and long
// lists scroll inside it. That way the main button is always in view and the
// phone's address bar stays put. CSS can do most of this (100dvh), except that
// an iPhone's keyboard covers the page without telling CSS, so we measure it.

const KEYBOARD_HEIGHT_LIMIT = 500

export function trackVisibleHeight(): void {
  const viewport = window.visualViewport
  if (!viewport) return // old browser: 100dvh from the stylesheet will do

  function update() {
    if (viewport!.scale > 1.01) return // zoomed in with two fingers: leave it alone
    const root = document.documentElement
    root.style.setProperty('--visible-height', `${viewport!.height}px`)

    const field = document.activeElement
    const isTyping = field instanceof HTMLInputElement && field.type !== 'file'
    const hasKeyboard = isTyping && viewport!.height < KEYBOARD_HEIGHT_LIMIT
    root.classList.toggle('keyboard-open', hasKeyboard)
    // An iPhone also pushes the page up to show the field. It already fits.
    window.scrollTo(0, 0)
    if (hasKeyboard) field.scrollIntoView({ block: 'nearest' })
  }

  viewport.addEventListener('resize', update)
  document.addEventListener('focusin', update)
  document.addEventListener('focusout', () => setTimeout(update, 0)) // once the focus has moved
  update()
}
