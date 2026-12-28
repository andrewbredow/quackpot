import { FAMILY, FAMILY_CATEGORIES, MIXED } from '../../shared/config.ts'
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
      {value === FAMILY && <span className="hint field-note">Mixes {FAMILY_CATEGORIES.join(', ')}.</span>}
    </label>
  )
}
