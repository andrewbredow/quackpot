import { FAMILY, MIXED, NOT_IN_MIXES } from '../../shared/config.ts'
import type { CategoryInfo } from '../../shared/types.ts'
import { categoryLabel } from '../labels.ts'

type Props = { categories: CategoryInfo[]; value: string; onChange: (category: string) => void }

export function CategorySelect({ categories, value, onChange }: Props) {
  return (
    <label className="field">
      <span className="field-label">Category</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={FAMILY}>{categoryLabel(FAMILY)}</option>
        <option value={MIXED}>{categoryLabel(MIXED)}</option>
        {categories.map((category) => (
          <option key={category.name}>{category.name}</option>
        ))}
      </select>
      {value === MIXED && <span className="hint field-note">Everything except {NOT_IN_MIXES.join(' and ')}.</span>}
      {value === FAMILY && <span className="hint field-note">Mixes Animals, Geography, General Knowledge and cartoons.</span>}
    </label>
  )
}
