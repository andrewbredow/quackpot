type Props = { text: string; button?: string; onButton?: () => void }

export function MessageScreen({ text, button, onButton }: Props) {
  return (
    <main className="screen centered">
      <p className="big-text">{text}</p>
      {button && (
        <button type="button" className="button" onClick={onButton}>
          {button}
        </button>
      )}
    </main>
  )
}
