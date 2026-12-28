import { expect, test } from 'vitest'
import { appHeight, type Measurements } from './appHeight.ts'

// An iPhone that is 393 x 852 points, with 59 for the clock and 34 for the home bar.
const iphoneApp: Measurements = { visible: 793, layout: 793, screen: 852, safeTop: 59, isPortrait: true, isIphoneApp: true, isTyping: false }

test('opened from an iPhone home screen, the missing strip is added back', () => {
  expect(appHeight(iphoneApp)).toBe(852)
})
test('an iPhone that gets it right is left alone', () => {
  expect(appHeight({ ...iphoneApp, visible: 852, layout: 852 })).toBe(852)
})
test('in a Safari tab, only the part between the bars', () => {
  expect(appHeight({ ...iphoneApp, visible: 659, layout: 659, safeTop: 0, isIphoneApp: false })).toBe(659)
})
test('while typing, only the part above the keyboard', () => {
  expect(appHeight({ ...iphoneApp, visible: 457, isTyping: true })).toBe(457)
})
test('on its side, and on Android, whatever is visible', () => {
  expect(appHeight({ ...iphoneApp, visible: 393, layout: 393, isPortrait: false })).toBe(393)
  expect(appHeight({ ...iphoneApp, visible: 800, layout: 800, screen: 851, safeTop: 51, isIphoneApp: false })).toBe(800)
})
