import { useEffect, useLayoutEffect, useRef } from 'react'

const LARGEST = 30
const SMALLEST = 21

type Props = {
  text: string
  /** Keeps the size and height it had, whatever changes below it. */
  isFrozen: boolean
}

/** The question, as large as fits. The longest ones on small phones can still scroll. */
export function FitText({ text, isFrozen }: Props) {
  const ref = useRef<HTMLHeadingElement>(null)
  const isFrozenRef = useRef(false)
  const heightRef = useRef(0)

  function fit() {
    const heading = ref.current
    if (!heading || isFrozenRef.current) return
    let size = LARGEST
    heading.style.fontSize = `${size}px`
    while (size > SMALLEST && heading.scrollHeight > heading.clientHeight + 1) {
      size--
      heading.style.fontSize = `${size}px`
    }
    heightRef.current = heading.getBoundingClientRect().height
  }

  // After every change on the screen.
  useLayoutEffect(() => {
    if (heightRef.current === 0) fit() // reloaded while frozen: find a size first
    isFrozenRef.current = isFrozen
    const { style } = ref.current!
    style.flexShrink = isFrozen ? '0' : ''
    style.height = isFrozen ? `${heightRef.current}px` : ''
    fit()
  })
  useEffect(() => {
    // And when the space changes, like when the keyboard opens.
    const observer = new ResizeObserver(fit)
    observer.observe(ref.current!.parentElement!)
    document.fonts.ready.then(fit)
    return () => observer.disconnect()
  }, [])

  return (
    <h1 ref={ref} className="question">
      {text}
    </h1>
  )
}
