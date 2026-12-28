import { WAGERS } from '../../shared/config.ts'

type Props = { left: number[]; chosen: number | null; onChoose: (wager: number) => void }

/** The wagers 1-10 as two rows of circles. Used ones are struck through. */
export function WagerPicker({ left, chosen, onChoose }: Props) {
  return (
    <div className="wagers" role="group" aria-label="Your wager">
      {WAGERS.map((wager) => {
        const isUsed = !left.includes(wager)
        return (
          <button
            key={wager}
            type="button"
            className={`wager ${isUsed ? 'used' : ''}`}
            disabled={isUsed}
            aria-pressed={wager === chosen}
            aria-label={isUsed ? `${wager}, already used` : `${wager}`}
            onClick={() => onChoose(wager)}
          >
            {wager}
          </button>
        )
      })}
    </div>
  )
}
