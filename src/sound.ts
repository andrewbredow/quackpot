// The quack is made on the spot with Web Audio, so there is no sound file.

import { load, save } from './storage.ts'

let audio: AudioContext | null = null
let isOn = load('sound') !== 'off'

/**
 * Phones only allow sound after a tap. Call this from tap handlers; doing it
 * more than once is harmless.
 */
export function unlockSound(): void {
  audio ??= new AudioContext()
  // If this fails there is no sound, which is no reason to stop the game.
  if (audio.state !== 'running') audio.resume().catch(() => {})
}

export function isSoundOn(): boolean {
  return isOn
}

export function setSoundOn(on: boolean): void {
  isOn = on
  save('sound', on ? 'on' : 'off')
  if (on) quack()
}

export function quack(): void {
  // Without a tap on this page yet, the browser would only log a warning.
  if (!isOn || audio?.state !== 'running') return
  quackOnce(audio, audio.currentTime, 0.2)
  quackOnce(audio, audio.currentTime + 0.24, 0.28)
}

function quackOnce(audio: AudioContext, start: number, length: number): void {
  // A buzzy tone that rises a little and then drops: "qu-ack".
  const voice = audio.createOscillator()
  voice.type = 'sawtooth'
  voice.frequency.setValueAtTime(190, start)
  voice.frequency.linearRampToValueAtTime(260, start + length * 0.25)
  voice.frequency.exponentialRampToValueAtTime(130, start + length)

  // Two filters act as the duck's bill and give it the nasal "a".
  const bill = audio.createBiquadFilter()
  bill.type = 'bandpass'
  bill.Q.value = 4
  bill.frequency.setValueAtTime(900, start)
  bill.frequency.linearRampToValueAtTime(1500, start + length * 0.3)
  bill.frequency.linearRampToValueAtTime(1000, start + length)

  const nose = audio.createBiquadFilter()
  nose.type = 'peaking'
  nose.frequency.value = 2600
  nose.Q.value = 3
  nose.gain.value = 12

  const volume = audio.createGain()
  volume.gain.setValueAtTime(0.0001, start)
  volume.gain.exponentialRampToValueAtTime(0.9, start + 0.02)
  volume.gain.setValueAtTime(0.9, start + length * 0.5)
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length)

  voice.connect(bill).connect(nose).connect(volume).connect(audio.destination)
  voice.start(start)
  voice.stop(start + length)
}
