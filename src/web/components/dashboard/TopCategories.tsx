import type { DashboardResponse } from '../../../../shared/api.ts'
import { gbpFromPence } from '../../lib/format.ts'
import { CategoryPill } from '../CategoryPill.tsx'
import { Card } from '../ui.tsx'

export function TopCategories({ year, categories, typeCodes }: {
  year: number
  categories: DashboardResponse['spend']['topCategories']
  typeCodes: string[]
}) {
  if (!categories.length) return null
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-gray-600">Top {categories.length} spending categories — {year}</h2>
      <Card className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="py-2 pl-4 text-left">Category</th>
              <th className="px-2 text-right">Monthly average</th>
              <th className="px-2 text-right">Share</th>
              <th className="pl-2 pr-4 text-right">This year</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={`${c.typeCode}-${c.label}`} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="py-2 pl-4"><CategoryPill label={c.label} typeCode={c.typeCode} typeCodes={typeCodes} /></td>
                <td className="px-2 text-right text-gray-500">{gbpFromPence(c.monthlyAveragePence)}</td>
                <td className="px-2 text-right text-gray-500">{c.share === null ? '—' : `${(c.share * 100).toFixed(1)}%`}</td>
                <td className="pl-2 pr-4 text-right font-semibold">{gbpFromPence(c.spentPence)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  )
}
