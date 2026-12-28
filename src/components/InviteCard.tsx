import { useState, type ReactNode } from 'react'

type Props = { code: string; startsOpen: boolean; children: ReactNode }

/** The room code, with the QR code and link folded away when they're no longer needed. */
export function InviteCard({ code, startsOpen, children }: Props) {
  const [isOpen, setIsOpen] = useState(startsOpen)
  return (
    <section className="card invite">
      <button type="button" className="invite-toggle" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <span>
          Room code <strong className={isOpen ? 'room-code' : 'room-code small'}>{code}</strong>
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {isOpen && children}
    </section>
  )
}
