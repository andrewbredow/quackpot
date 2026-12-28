import { useRef } from 'react'
import { Dialog } from './Dialog.tsx'

type Props = {
  title: string
  text: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Asks "are you sure?" over a grayed-out screen. */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    // The focus is on Cancel, so that a stray Enter does no harm.
    <Dialog title={title} focusRef={cancelRef} onCancel={onCancel}>
      <p>{text}</p>
      <button type="button" className="button danger" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button type="button" className="button secondary" onClick={onCancel} ref={cancelRef}>
        {cancelLabel}
      </button>
    </Dialog>
  )
}
