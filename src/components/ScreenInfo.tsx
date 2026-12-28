import { useEffect, useRef, useState } from 'react'

/**
 * What this phone says about its screen, for when the layout looks wrong on a
 * phone we can't test. Only shown by `npm run dev`, never online.
 */
export function ScreenInfo() {
  const [isOpen, setIsOpen] = useState(false)
  if (!import.meta.env.DEV) return null
  return (
    <>
      <button type="button" className="link-button" onClick={() => setIsOpen(true)}>
        Screen info
      </button>
      {isOpen && <ScreenInfoDialog onClose={() => setIsOpen(false)} />}
    </>
  )
}

function ScreenInfoDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [rows, setRows] = useState(measure)

  useEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    const timer = setInterval(() => setRows(measure()), 500) // phones can change their mind
    return () => {
      clearInterval(timer)
      dialog.close()
    }
  }, [])

  return (
    <dialog ref={dialogRef} className="confirm screen-info" aria-label="Screen info" onCancel={onClose}>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="button teal small" onClick={onClose}>
        Close
      </button>
    </dialog>
  )
}

function measure(): [name: string, value: string][] {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string) => styles.getPropertyValue(name).trim() || '?'
  const insets = ['top', 'right', 'bottom', 'left'].map((side) => parseFloat(read(`--inset-${side}`)) || 0)
  const modes = ['standalone', 'fullscreen', 'minimal-ui', 'browser']
  const button = document.querySelector('.bottom .button, .bottom .bottom-note, .home .button')
  const isAppleApp = 'standalone' in navigator ? String(navigator.standalone) : 'not Apple'
  return [
    ['innerHeight', round(window.innerHeight)],
    ['visualViewport', round(window.visualViewport?.height)],
    ['screen.height', round(window.screen.height)],
    ['100dvh', heightOf('100dvh')],
    ['100svh', heightOf('100svh')],
    ['100lvh', heightOf('100lvh')],
    ['html / body', `${round(document.documentElement.clientHeight)} / ${round(document.body.clientHeight)}`],
    ['fixed, inset 0', heightOf('auto')],
    ['safe areas T R B L', insets.join('  ')],
    ['display mode', modes.find((mode) => matchMedia(`(display-mode: ${mode})`).matches) ?? '?'],
    ['standalone', isAppleApp],
    ['we use', `${read('--visible-height')}, bottom ${read('--safe-bottom')}`],
    ['button ends at', round(button?.getBoundingClientRect().bottom)],
  ]
}

/** Lets the browser work out a height, by trying it on an invisible element. */
function heightOf(height: string): string {
  const probe = document.createElement('div')
  probe.style.cssText = `position: fixed; top: 0; bottom: ${height === 'auto' ? 0 : 'auto'}; height: ${height}; visibility: hidden`
  document.body.append(probe)
  const measured = probe.getBoundingClientRect().height
  probe.remove()
  return round(measured)
}

function round(value: number | undefined): string {
  return value === undefined ? '?' : String(Math.round(value * 10) / 10)
}
