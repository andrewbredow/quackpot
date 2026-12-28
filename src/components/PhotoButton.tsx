import type { ChangeEvent } from 'react'
import { shrinkPhoto } from '../photo.ts'

type Props = { label: string; onPhoto: (photo: string) => void; onError: (message: string) => void }

/** Opens the phone's photos or camera, and gives back a small square photo. */
export function PhotoButton({ label, onPhoto, onError }: Props) {
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so choosing the same photo again works
    if (!file) return
    try {
      onPhoto(await shrinkPhoto(file))
    } catch {
      onError('That photo could not be opened. Please try another one.')
    }
  }
  return (
    <label className="button secondary small">
      {label}
      <input type="file" accept="image/*" onChange={choose} className="visually-hidden" />
    </label>
  )
}
