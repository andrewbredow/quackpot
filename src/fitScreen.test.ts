import { expect, test } from 'vitest'
import { fitScreen, hasKeyboard, type Measurements } from './fitScreen.ts'

// An iPhone of 393 x 852 points, with 59 for the clock and 34 for the home bar.
const app: Measurements = { visible: 852, layout: 852, screen: 852, insetTop: 59, insetBottom: 34, isPortrait: true, isIphoneApp: true }

test('never taller than what the phone reports', () => {
  for (const layout of [852, 793, 759, 500]) {
    for (const visible of [852, 793, 759, 457]) {
      for (const isIphoneApp of [true, false]) {
        const { height } = fitScreen({ ...app, visible, layout, isIphoneApp })
        expect(height).toBeLessThanOrEqual(Math.min(visible, layout))
      }
    }
  }
})
test('the whole screen: leave room for the home bar', () => {
  expect(fitScreen(app)).toEqual({ height: 852, safeBottom: 34 })
})
test('a page that ends early is above the home bar already', () => {
  expect(fitScreen({ ...app, visible: 793, layout: 793 })).toEqual({ height: 793, safeBottom: 0 })
  expect(fitScreen({ ...app, visible: 832, layout: 832 })).toEqual({ height: 832, safeBottom: 14 })
})
test('unbelievable numbers change nothing', () => {
  expect(fitScreen({ ...app, screen: 2000 }).safeBottom).toBe(34)
  expect(fitScreen({ ...app, screen: 0 }).safeBottom).toBe(34)
  expect(fitScreen({ ...app, screen: NaN }).safeBottom).toBe(34)
})
test('in a browser tab, on its side, and with the keyboard open', () => {
  expect(fitScreen({ ...app, visible: 659, layout: 659, insetBottom: 0, isIphoneApp: false })).toEqual({ height: 659, safeBottom: 0 })
  expect(fitScreen({ ...app, visible: 393, layout: 393, insetBottom: 21, isPortrait: false })).toEqual({ height: 393, safeBottom: 21 })
  expect(fitScreen({ ...app, visible: 457 })).toEqual({ height: 457, safeBottom: 34 })
})

test('a keyboard, on small and large phones', () => {
  const signs = { isTyping: true, isTouchScreen: true }
  expect(hasKeyboard({ ...signs, screen: 667, visible: 293 })).toBe(true)
  expect(hasKeyboard({ ...signs, screen: 956, visible: 540 })).toBe(true)
  expect(hasKeyboard({ ...signs, screen: 667, visible: 553 })).toBe(false)
  expect(hasKeyboard({ ...signs, screen: 956, visible: 790 })).toBe(false)
  expect(hasKeyboard({ ...signs, screen: 956, visible: 540, isTyping: false })).toBe(false)
  expect(hasKeyboard({ isTyping: true, isTouchScreen: false, screen: 1080, visible: 700 })).toBe(false)
})
