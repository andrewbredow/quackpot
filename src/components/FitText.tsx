import { useEffect, useLayoutEffect, useRef } from 'react'

const LARGEST = 30
const SMALLEST = 21

/** The question, as large as fits. The longest ones on small phones can still scroll. */
export function FitText({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null)

  function fit() {
    const heading = ref.current
    if (!heading) return
    let size = LARGEST
    heading.style.fontSize = `${size}px`
    while (size > SMALLEST && heading.scrollHeight > heading.clientHeight + 1) {
      size--
      heading.style.fontSize = `${size}px`
    }
  }

  useLayoutEffect(fit) // after every change on the screen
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
