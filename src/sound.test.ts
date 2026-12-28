import { beforeEach, describe, expect, test, vi } from 'vitest'
import { REACTIONS } from '../shared/reactions.ts'

/** Notes which tones were made, without a sound card. */
let tones: { pitches: number[]; start: number; end: number }[]
let isBroken: boolean
let now: number

class FakeAudio {
  state = 'running'
  currentTime = 0
  destination = {}
  createOscillator() {
    if (isBroken) throw new Error('no sound card')
    const tone = { pitches: [] as number[], start: 0, end: 0 }
    tones.push(tone)
    const note = (pitch: number) => tone.pitches.push(pitch)
    return {
      frequency: { setValueAtTime: note, linearRampToValueAtTime: note, exponentialRampToValueAtTime: note },
      connect: (next: unknown) => next,
      start: (time: number) => (tone.start = time),
      stop: (time: number) => (tone.end = time),
    }
  }
  private node() {
    const value = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }
    return { frequency: { ...value }, Q: { ...value }, gain: { ...value }, connect: (next: unknown) => next }
  }
  createBiquadFilter = this.node
  createGain = this.node
}

let sound: typeof import('./sound.ts')
beforeEach(async () => {
  tones = []
  isBroken = false
  now = 10_000
  vi.stubGlobal('AudioContext', FakeAudio)
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.resetModules() // a fresh one, that hasn't played anything yet
  sound = await import('./sound.ts')
})

describe('the sound of a heckle', () => {
  test('each has its own, and all are short', () => {
    sound.unlockSound()
    const calls = REACTIONS.map(({ id }) => {
      now += 1000
      tones = []
      sound.playReaction(id, 0)
      expect(Math.max(...tones.map((tone) => tone.end))).toBeLessThanOrEqual(0.6)
      return JSON.stringify(tones)
    })
    expect(new Set(calls).size).toBe(4)
  })

  test('"Really?" goes up like a question, and the laugh is several quacks', () => {
    sound.unlockSound()
    sound.playReaction('really', 0)
    const [{ pitches }] = tones
    expect(pitches.at(-1)).toBeGreaterThan(pitches[0] * 1.5)
    now += 1000
    tones = []
    sound.playReaction('ha', 0)
    expect(tones.length).toBeGreaterThan(2)
  })

  test('the pitch depends on the duck', () => {
    sound.unlockSound()
    for (const duck of [0, 1, 2]) {
      sound.playReaction('quack', duck)
      now += 1000
    }
    expect(new Set(tones.map((tone) => Math.round(tone.pitches[0]))).size).toBe(3)
  })

  test('at most one a second', () => {
    sound.unlockSound()
    for (let i = 0; i < 20; i++) {
      sound.playReaction('quack', i)
      now += 100
    }
    expect(tones).toHaveLength(2)
  })

  test('nothing before the first tap, with the sound off, or without a sound card', () => {
    sound.playReaction('quack', 0)
    expect(tones).toHaveLength(0)

    sound.unlockSound()
    sound.setSoundOn(false)
    sound.playReaction('quack', 0)
    expect(tones).toHaveLength(0)

    sound.setSoundOn(true)
    isBroken = true
    expect(() => sound.playReaction('quack', 0)).not.toThrow()
  })
})
