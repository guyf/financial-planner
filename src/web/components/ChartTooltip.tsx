import { gbp } from '../lib/format.ts'

export interface TooltipLine {
  label: string
  value: number
  colour?: string
}

export function TooltipBox({ title, lines, totals = [] }: { title: string; lines: TooltipLine[]; totals?: TooltipLine[] }) {
  const row = ({ label, value, colour }: TooltipLine) => (
    <div key={label} className="flex justify-between gap-6">
      <span style={{ color: colour }}>{label}</span>
      <span className="font-medium text-gray-700">{gbp(value)}</span>
    </div>
  )
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-lg">
      <p className="mb-2 font-semibold text-gray-800">{title}</p>
      {lines.map(row)}
      {totals.length > 0 && <div className="mt-1.5 border-t border-gray-100 pt-1.5 font-semibold">{totals.map(row)}</div>}
    </div>
  )
}
