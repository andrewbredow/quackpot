import { useEffect, useId, useRef } from 'react'

type Props = {
  title: string
  text: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Asks "are you sure?" over a grayed-out screen. This is the browser's own
 * <dialog>, which keeps the focus inside and closes on Escape by itself.
 */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    cancelRef.current!.focus() // so that a stray Enter does no harm
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="confirm"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault() // React removes the dialog; the browser shouldn't
        onCancel()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p>{text}</p>
      <button type="button" className="button danger" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button type="button" className="button secondary" onClick={onCancel} ref={cancelRef}>
        {cancelLabel}
      </button>
    </dialog>
  )
}
