// Keeps phones on the current version of the game.
//
// The game is one page that never loads again by itself, so a tab or home screen
// app that wakes up after days still runs the version it was opened with. The
// server says which build it is with everything it sends. If ours is another
// one, the page reloads, but only where nobody loses anything by it.

import { BUILD } from '../shared/build.ts'
import { load, save } from './storage.ts'

/** How long to wait after each try. Right after an update, some servers still give the old version. */
const WAITS_MS = [60_000, 5 * 60_000, 30 * 60_000]
const LOOK_AGAIN_MS = 10_000

let serverBuild = BUILD
let isSafeScreen = false
let isTrying = false

/** The local version, "dev", never reloads for this. */
const isOutdated = () => BUILD !== 'dev' && serverBuild !== 'dev' && serverBuild !== BUILD

export function noteServerBuild(build: string | undefined): void {
  if (!build) return
  serverBuild = build
  void refreshIfSafe()
}

/** Screens say whether a reload would cost the player anything. */
export function setSafeToRefresh(isSafe: boolean): void {
  isSafeScreen = isSafe
  void refreshIfSafe()
}

/** For a screen this version doesn't know: better a moment of loading than nothing at all. */
export function refreshNow(): void {
  if (BUILD !== 'dev' && canTryNow()) reload()
}

/** Someone is typing, choosing, or has a window open. */
function isBusy(): boolean {
  if (document.querySelector('dialog[open]') || document.activeElement?.matches('input, select, textarea')) return true
  return [...document.querySelectorAll('input')].some((input) => input.type !== 'file' && input.value !== '')
}

async function refreshIfSafe(): Promise<void> {
  const mayReload = () => isOutdated() && isSafeScreen && !isBusy() && document.visibilityState === 'visible'
  if (isTrying || !mayReload() || !canTryNow()) return
  isTrying = true
  const isReady = await isNewVersionReady()
  isTrying = false
  if (isReady && mayReload()) reload()
}

type Tries = { build: string; count: number; at: number }

/** Never a loop: after a try it waits a minute, then five, then half an hour. */
function canTryNow(): boolean {
  const tries = readTries()
  if (tries?.build !== serverBuild) return true
  return Date.now() - tries.at > WAITS_MS[Math.min(tries.count, WAITS_MS.length) - 1]
}

function readTries(): Tries | null {
  try {
    return JSON.parse(load('refresh') ?? 'null')
  } catch {
    return null
  }
}

function reload(): void {
  const tries = readTries()
  const count = tries?.build === serverBuild ? tries.count + 1 : 1
  save('refresh', JSON.stringify({ build: serverBuild, count, at: Date.now() } satisfies Tries))
  // A browser that can't remember this could go on forever, so then we don't start.
  if (readTries()?.count !== count) return
  location.reload()
}

/** Is the new page there, with all of its files? For a minute or two after an update it may not be. */
async function isNewVersionReady(): Promise<boolean> {
  try {
    const page = await (await fetch('/', { cache: 'no-store' })).text()
    const files = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, file]) => file)
    if (files.length > 0 && files.every((file) => document.querySelector(`[src="${file}"], [href="${file}"]`))) return false // still the old one
    const types = await Promise.all(files.map(async (file) => (await fetch(file, { cache: 'no-store' })).headers.get('Content-Type') ?? ''))
    return types.every((type) => /javascript|css/.test(type)) // a missing file gives the page itself
  } catch {
    return false
  }
}

/** `askServer` asks for the current build. Inside a room it comes by itself. */
export function watchForNewBuild(askServer: () => void): () => void {
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return
    askServer()
    void refreshIfSafe()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', onVisible)
  // A field that is no longer in use, or a wait that is over, isn't an event.
  const timer = setInterval(() => void refreshIfSafe(), LOOK_AGAIN_MS)
  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', onVisible)
    clearInterval(timer)
  }
}
