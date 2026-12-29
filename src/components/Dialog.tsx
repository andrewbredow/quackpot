import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'

type Props = {
  title: string
  className?: string
  aside?: ReactNode // next to the title
  /** What has the focus at first. */
  focusRef: RefObject<HTMLElement | null>
  onCancel: () => void
  children: ReactNode
}

/**
 * A window over a grayed-out screen. This is the browser's own <dialog>, which
 * keeps the focus inside and closes on Escape by itself.
 */
export function Dialog({ title, className = '', aside, focusRef, onCancel, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    focusRef.current!.focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={`confirm ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A file chooser that is closed without a choice says "cancel" too.
        if (event.target !== event.currentTarget) return
        event.preventDefault() // React removes the dialog; the browser shouldn't
        onCancel()
      }}
    >
      {aside}
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
