import { wagersFor } from '../../shared/config.ts'

type Props = { rounds: number; left: number[]; chosen: number | null; onChoose: (wager: number) => void }

/** A circle for every wager, five in a row. Used ones are struck through. */
export function WagerPicker({ rounds, left, chosen, onChoose }: Props) {
  const wagers = wagersFor(rounds)
  return (
    <div className={wagers.length > 10 ? 'wagers many' : 'wagers'} role="group" aria-label="Your wager">
      {wagers.map((wager) => {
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
