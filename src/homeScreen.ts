// Suggesting the home screen icon, which opens the game without an address bar.
//
// Android (Chrome) tells us when the game can be added, with an event that has
// a prompt we can show later. It only does so on https, and not if the icon is
// already there. An iPhone never tells us anything: all we can do is explain.

import { load, save } from './storage.ts'

/** Chrome's event; TypeScript doesn't know it because it isn't a standard. */
type InstallPromptEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
type NavigatorWithRelatedApps = Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }

let installPrompt: InstallPromptEvent | null = null
let isInstalled = false
const listeners = new Set<() => void>()

function tellListeners() {
  for (const listener of listeners) listener()
}

/** Call this right away: the event can come before the first screen is drawn. */
export function listenForInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // we'll ask at a better moment than the browser would
    installPrompt = event as InstallPromptEvent
    tellListeners()
  })
  window.addEventListener('appinstalled', () => {
    isInstalled = true
    tellListeners()
  })
  const { getInstalledRelatedApps } = navigator as NavigatorWithRelatedApps
  getInstalledRelatedApps?.call(navigator).then(
    (apps) => {
      isInstalled ||= apps.length > 0
      tellListeners()
    },
    () => {}, // not allowed here; then we just don't know
  )
}

export function onHomeScreenChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Opened from the home screen of an iPhone or iPad. Only Apple has this setting. */
export function isIphoneApp(): boolean {
  return 'standalone' in navigator && navigator.standalone === true
}

export function isOpenedFromHomeScreen(): boolean {
  return isIphoneApp() || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
}

function isIphoneOrIpad(): boolean {
  // An iPad says it's a Mac, but Macs don't have touch screens.
  const isIpad = navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1
  return isIpad || /iPhone|iPad|iPod/.test(navigator.userAgent)
}

/** What to suggest on this device: a button, an explanation, or nothing. */
export function homeScreenSuggestion(): 'button' | 'steps' | null {
  if (isInstalled || isOpenedFromHomeScreen() || load('homeScreenTip') === 'seen') return null
  if (isIphoneOrIpad()) return 'steps'
  const isPhone = matchMedia('(pointer: coarse)').matches
  return installPrompt && isPhone ? 'button' : null
}

export function dismissHomeScreenTip(): void {
  save('homeScreenTip', 'seen')
  tellListeners()
}

/** Must be called from a tap. Whatever the answer, we don't ask again. */
export async function addToHomeScreen(): Promise<void> {
  const prompt = installPrompt
  installPrompt = null // it works only once
  await prompt?.prompt().catch(() => {})
  dismissHomeScreenTip()
}
