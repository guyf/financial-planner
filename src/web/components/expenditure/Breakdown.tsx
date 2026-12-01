import { useState } from 'react'
import { gbpFromPence, MONTHS } from '../../lib/format.ts'
import { Card } from '../ui.tsx'
import type { Category, Lookups } from './lookups.ts'

/** This year's spending by category and month. Income and uncategorised sit at the foot of each type. */
export function Breakdown({ data }: { data: Lookups }) {
  const [showUnused, setShowUnused] = useState(false)
  const keys = MONTHS.map((_, i) => `${data.year}-${String(i + 1).padStart(2, '0')}`)
  const spend = new Map(data.breakdown.map((b) => [b.categoryId, b.months]))
  const used = (c: Category) => Object.values(spend.get(c.id) ?? {}).some((v) => v !== 0)
  const pinned = (c: Category) => (c.role === 'income' ? 1 : c.role === 'uncategorised' ? 2 : 0)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-600">Spending by category, {data.year}</h2>
        <button type="button" aria-pressed={showUnused} onClick={() => setShowUnused((v) => !v)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-500">
          {showUnused ? 'Hide unused' : 'Show unused'}
        </button>
      </div>
      {data.categoryTypes.map((type) => {
        const categories = data.categories
          .filter((c) => c.typeCode === type.code && (showUnused || used(c)))
          .sort((a, b) => pinned(a) - pinned(b))
        if (!categories.length) return null
        const total = (key: string) => categories.filter((c) => !c.excludeFromTotals).reduce((sum, c) => sum + (spend.get(c.id)?.[key] ?? 0), 0)
        const row = (label: string, value: (key: string) => number, className: string) => (
          <tr key={label} className={`border-t border-gray-100 ${className}`}>
            <th scope="row" className="py-1.5 pl-4 pr-3 text-left font-medium">{label}</th>
            {keys.map((key) => <td key={key} className="px-2 text-right">{value(key) ? gbpFromPence(value(key)) : '—'}</td>)}
            <td className="pl-2 pr-4 text-right font-semibold">{gbpFromPence(keys.reduce((sum, key) => sum + value(key), 0))}</td>
          </tr>
        )
        return (
          <Card key={type.code} className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="py-2 pl-4 text-left">{type.label}</th>
                  {MONTHS.map((m) => <th key={m} className="px-2 text-right">{m}</th>)}
                  <th className="pl-2 pr-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c) => row(c.label, (key) => spend.get(c.id)?.[key] ?? 0, !used(c) || c.excludeFromTotals ? 'text-gray-400' : 'text-gray-700'))}
                {row('Total', total, 'bg-gray-50 font-bold')}
              </tbody>
            </table>
          </Card>
        )
      })}
    </div>
  )
}
