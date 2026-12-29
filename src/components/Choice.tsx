import type { ReactNode } from 'react'

type Props<Value> = {
  label: string
  options: { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
}

/** A row of buttons where one is on. */
export function Choice<Value extends string>({ label, options, value, onChange }: Props<Value>) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="choice" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

type SwitchProps = { label: ReactNode; hint?: string; isOn: boolean; onChange: (isOn: boolean) => void }

export function Switch({ label, hint, isOn, onChange }: SwitchProps) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={isOn} onClick={() => onChange(!isOn)}>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="switch-track" />
    </button>
  )
}
