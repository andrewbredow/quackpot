// Getting rid of the browser's address bar. A web page can't simply hide it:
// Android can go full screen after a tap, and an iPhone only leaves it out when
// the game is opened from the home screen.

export function isOpenedFromHomeScreen(): boolean {
  const isOnIphone = 'standalone' in navigator && navigator.standalone === true
  return isOnIphone || matchMedia('(display-mode: standalone)').matches
}

export function canGoFullScreen(): boolean {
  const isTouchScreen = matchMedia('(pointer: coarse)').matches
  return isTouchScreen && document.fullscreenEnabled === true && !document.fullscreenElement && !isOpenedFromHomeScreen()
}

/** Must be called from a tap. Returns false if the phone refused. */
export async function goFullScreen(): Promise<boolean> {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    return true
  } catch {
    return false
  }
}

export function shouldSuggestHomeScreen(): boolean {
  return /iPhone|iPod/.test(navigator.userAgent) && !isOpenedFromHomeScreen()
}
