import type { Lookups } from './lookups.ts'

export function CategorySelect({ data, value, onChange, label, empty = 'Choose a category', className = '' }: {
  data: Lookups
  value: string
  onChange: (id: string) => void
  label: string
  empty?: string
  className?: string
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className={`rounded border border-gray-200 px-1.5 py-1 text-xs ${className || 'bg-white'}`}>
      <option value="">{empty}</option>
      {data.categoryTypes.map((type) => (
        <optgroup key={type.code} label={type.label}>
          {data.categories.filter((c) => c.typeCode === type.code).map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
