/** Small shared UI pieces. */
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Panel({
  title,
  children,
  aside,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: [T, ReactNode][]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="flex rounded-md bg-slate-100 p-0.5 text-sm">
      {options.map(([v, label]) => (
        <button
          key={v}
          disabled={disabled}
          onClick={() => onChange(v)}
          className={`flex-1 rounded px-2 py-1 transition ${
            v === value ? 'bg-white font-medium shadow-sm' : 'text-slate-500 hover:text-slate-700'
          } disabled:opacity-50`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  hint,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <label className="block space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-500">{label}</span>
        <span className="font-medium text-slate-700 tabular-nums">{display}</span>
      </div>
      <input
        type="range"
        className="w-full accent-house-blue"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <div className="text-right text-xs text-slate-400">{hint}</div>}
    </label>
  )
}

export function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`rounded px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 ${props.className ?? ''}`}
    />
  )
}
