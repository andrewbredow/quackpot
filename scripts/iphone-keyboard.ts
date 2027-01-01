// A pretend iPhone keyboard, for test browsers, which don't have one.
//
// On an iPhone the keyboard covers the page without making it smaller, and
// Safari then slides the whole page up to show the field you're in. How far
// comes from Safari's own code (_zoomToFocusRect in WKWebViewIOS.mm): nothing
// if the field is in view and at least 50 points above the keyboard, and
// otherwise so far that the field is in the middle of what is left.

import type { Page } from 'playwright'

const ABOVE_KEYBOARD = 50

/**
 * Call it before the page loads. `keyboard` is how much it covers, with the bar
 * on top of it. With `slidesAnyway` Safari always slides and never goes back, to
 * see if the screen moves along.
 */
export async function addIphoneKeyboard(page: Page, keyboard: number, slidesAnyway = false): Promise<void> {
  await page.addInitScript(
    ({ keyboard, spare, slidesAnyway }) => {
      const view = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1 })
      Object.defineProperty(window, 'visualViewport', { value: view })
      const slideTo = (top: number) => {
        const offset = Math.min(Math.max(0, top), innerHeight - view.height)
        if (offset === view.offsetTop) return
        view.offsetTop = view.pageTop = offset
        view.dispatchEvent(new Event('scroll'))
      }
      window.scrollTo = ((x: number | ScrollToOptions, y?: number) => slidesAnyway || slideTo(typeof x === 'number' ? (y ?? 0) : (x.top ?? 0))) as typeof window.scrollTo
      const isField = (element: Element | null) => element instanceof HTMLInputElement && element.type !== 'file'
      const resize = (height: number) => {
        if (height === view.height) return
        view.height = height
        view.dispatchEvent(new Event('resize'))
      }
      const showField = (field: Element, { top, bottom }: DOMRect) => {
        if (document.activeElement !== field) return
        if (slidesAnyway) return slideTo((innerHeight - view.height) / 2)
        const isInView = top >= view.offsetTop && bottom <= view.offsetTop + view.height - spare
        if (!isInView) slideTo(top - (view.height - (bottom - top)) / 2)
      }
      addEventListener(
        'focusin',
        ({ target }) => {
          const field = target as Element
          if (!isField(field)) return
          const isOpen = view.height < innerHeight
          // Opening takes a moment. After that Safari goes by where the field is.
          setTimeout(() => {
            if (!isField(document.activeElement)) return
            resize(innerHeight - keyboard)
            showField(field, field.getBoundingClientRect())
          }, isOpen ? 50 : 250)
        },
        true,
      )
      addEventListener('focusout', () =>
        setTimeout(() => {
          if (isField(document.activeElement)) return
          resize(innerHeight)
          slideTo(0)
        }, 50),
      )
    },
    { keyboard, spare: ABOVE_KEYBOARD, slidesAnyway },
  )
}

/** What someone sees above the keyboard: parts of the page from the top of the phone. */
export function seenAboveKeyboard(page: Page): Promise<{ top: number; height: number }> {
  return page.evaluate(() => ({ top: window.visualViewport!.offsetTop, height: window.visualViewport!.height }))
}
