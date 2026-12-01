import { useState, type ReactNode } from 'react'
import { gbp } from '../lib/format.ts'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-gray-200 bg-white shadow-sm ${className}`}>{children}</div>
}

export function Message({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'error' }) {
  return <p className={`py-16 text-center text-sm ${tone === 'error' ? 'text-red-600' : 'text-gray-400'}`}>{children}</p>
}

function Label({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
        {hint && <span title={hint} className="cursor-help text-gray-400">ⓘ</span>}
      </span>
      {children}
    </label>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  hint?: string
  prefix?: string
  suffix?: string
  step?: number
  min?: number
  max?: number
}

/** While being typed in, shows exactly what was typed. Only values within range are passed on. */
export function NumberField({ label, value, onChange, hint, prefix, suffix, step = 1, min, max }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Label label={label} hint={hint}>
      <span className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-500">
        {prefix && <span className="text-sm text-gray-400">{prefix}</span>}
        <input
          type="number"
          className="w-full min-w-0 bg-transparent text-sm font-medium text-gray-800 outline-none"
          value={draft ?? String(value)}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            setDraft(e.target.value)
            const next = e.target.valueAsNumber
            if (Number.isFinite(next) && next >= (min ?? -Infinity) && next <= (max ?? Infinity)) onChange(next)
          }}
          onBlur={() => setDraft(null)}
        />
        {suffix && <span className="text-sm text-gray-400">{suffix}</span>}
      </span>
    </Label>
  )
}

export function SelectField({ label, hint, value, onChange, options }: {
  label: string
  hint?: string
  value: number
  onChange: (value: number) => void
  options: { value: number; label: string }[]
}) {
  return (
    <Label label={label} hint={hint}>
      <select
        className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-800"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Label>
  )
}

export function Fact({ label, value, sub, hint }: { label: string; value: string; sub?: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
        {hint && <span title={hint} className="cursor-help text-gray-400">ⓘ</span>}
      </span>
      <span className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-600">{value}</span>
      {sub && <span className="text-xs leading-relaxed text-gray-400">{sub}</span>}
    </div>
  )
}

/** An amount in pounds that turns into a box when clicked. */
export function EditableMoney({ pounds, onSave, empty, label, allowNegative = false }: {
  pounds: number
  onSave: (pounds: number) => void
  empty: string
  label: string
  allowNegative?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null) {
    return (
      <button
        type="button"
        title={`Edit ${label}`}
        className="cursor-text rounded px-1 py-0.5 tabular-nums hover:bg-indigo-50 hover:text-indigo-700"
        onClick={() => setDraft(pounds ? String(pounds) : '')}
      >
        {pounds ? gbp(pounds) : <span className="text-gray-300">{empty}</span>}
      </button>
    )
  }
  const save = () => {
    const next = draft.trim() === '' ? 0 : Number(draft)
    if (Number.isFinite(next) && next !== pounds && (allowNegative || next >= 0)) onSave(next)
    setDraft(null)
  }
  return (
    <input
      autoFocus
      type="number"
      aria-label={label}
      value={draft}
      className="w-24 rounded border border-indigo-300 px-1 py-0.5 text-right text-xs tabular-nums outline-none"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}

/** Losses in red and brackets, gains in green. */
export function Signed({ pounds }: { pounds: number }) {
  if (pounds === 0) return <span className="text-gray-400">—</span>
  return pounds < 0
    ? <span className="text-red-600">({gbp(-pounds)})</span>
    : <span className="text-emerald-700">{gbp(pounds)}</span>
}

export function Percent({ value }: { value: number | null }) {
  if (value === null || value === 0) return <span className="text-gray-400">—</span>
  return <span className={value < 0 ? 'text-red-600' : 'text-emerald-700'}>{value > 0 ? '+' : ''}{value.toFixed(1)}%</span>
}
