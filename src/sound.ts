// The ducks are made on the spot with Web Audio, so there are no sound files.

import type { Reaction } from '../shared/reactions.ts'
import { load, save } from './storage.ts'

let audio: AudioContext | null = null
let isOn = load('sound') !== 'off'

/**
 * Phones only allow sound after a tap. Call this from tap handlers; doing it
 * more than once is harmless.
 */
export function unlockSound(): void {
  try {
    audio ??= new AudioContext()
    // If this fails there is no sound, which is no reason to stop the game.
    if (audio.state !== 'running') audio.resume().catch(() => {})
  } catch {
    // This browser has no sound at all.
  }
}

export function isSoundOn(): boolean {
  return isOn
}

export function setSoundOn(on: boolean): void {
  isOn = on
  save('sound', on ? 'on' : 'off')
  if (on) quack()
}

/** One noise from a duck. Times are in seconds, pitches in hertz. */
type Call = {
  at: number // after the start
  length: number
  from: number // where the pitch starts...
  via: number // ...what it goes to first...
  to: number // ...and where it ends
  loudness?: number
}

/** The two quacks after a wrong answer. */
const WRONG: Call[] = [
  { at: 0, length: 0.2, from: 190, via: 260, to: 130 },
  { at: 0.24, length: 0.28, from: 190, via: 260, to: 130 },
]

const REACTION_CALLS: Record<Reaction, Call[]> = {
  // A plain quack.
  quack: [{ at: 0, length: 0.26, from: 200, via: 270, to: 140 }],
  // "Quaaa-ack?" The pitch goes up at the end, like a question.
  really: [{ at: 0, length: 0.42, from: 190, via: 170, to: 370 }],
  // Laughing: short ones, each a little lower.
  ha: [0, 1, 2, 3].map((number) => ({ at: number * 0.12, length: 0.09, from: 310 - number * 25, via: 340 - number * 25, to: 230 - number * 25, loudness: 0.7 })),
  // A long, proud honk.
  bold: [{ at: 0, length: 0.5, from: 130, via: 165, to: 150 }],
}

export function quack(): void {
  play(WRONG, 1)
}

/** A soft one for each number of the countdown. */
export function countingQuack(): void {
  play([{ at: 0, length: 0.16, from: 210, via: 260, to: 170, loudness: 0.3 }], 1.1)
}

const QUIET_FOR_MS = 1000
let lastReactionAt = -Infinity

/**
 * The sound of a heckle, at the pitch of the duck that was heckled. At most one
 * a second: with a room full of hecklers it would be a wall of noise.
 */
export function playReaction(reaction: Reaction, duck: number): void {
  if (performance.now() - lastReactionAt < QUIET_FOR_MS) return
  // From a bit lower to a bit higher than normal. The 7 mixes them up, so that
  // ducks 1 and 2 don't sound almost the same.
  const pitch = 0.8 + (((duck * 7) % 20) / 19) * 0.55
  if (play(REACTION_CALLS[reaction], pitch)) lastReactionAt = performance.now()
}

/** Returns whether it could play. Never throws: a silent duck is no disaster. */
function play(calls: Call[], pitch: number): boolean {
  // Without a tap on this page yet, the browser would only log a warning.
  if (!isOn || audio?.state !== 'running') return false
  try {
    for (const call of calls) makeCall(audio, call, pitch)
    return true
  } catch {
    return false
  }
}

function makeCall(audio: AudioContext, call: Call, pitch: number): void {
  const start = audio.currentTime + call.at
  const end = start + call.length

  // A buzzy tone.
  const voice = audio.createOscillator()
  voice.type = 'sawtooth'
  voice.frequency.setValueAtTime(call.from * pitch, start)
  voice.frequency.linearRampToValueAtTime(call.via * pitch, start + call.length * 0.3)
  voice.frequency.exponentialRampToValueAtTime(call.to * pitch, end)

  // Two filters act as the duck's bill and give it the nasal "a".
  const bill = audio.createBiquadFilter()
  bill.type = 'bandpass'
  bill.Q.value = 4
  bill.frequency.setValueAtTime(900 * pitch, start)
  bill.frequency.linearRampToValueAtTime(1500 * pitch, start + call.length * 0.3)
  bill.frequency.linearRampToValueAtTime(1000 * pitch, end)

  const nose = audio.createBiquadFilter()
  nose.type = 'peaking'
  nose.frequency.value = 2600
  nose.Q.value = 3
  nose.gain.value = 12

  const loudness = 0.9 * (call.loudness ?? 1)
  const volume = audio.createGain()
  volume.gain.setValueAtTime(0.0001, start)
  volume.gain.exponentialRampToValueAtTime(loudness, start + 0.02)
  volume.gain.setValueAtTime(loudness, start + call.length * 0.5)
  volume.gain.exponentialRampToValueAtTime(0.0001, end)

  voice.connect(bill).connect(nose).connect(volume).connect(audio.destination)
  voice.start(start)
  voice.stop(end)
}
