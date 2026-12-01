import type { DashboardResponse, SubtotalRow } from '../../../../shared/api.ts'
import { useSetBudget } from '../../lib/api.ts'
import { gbpFromPence, MONTHS } from '../../lib/format.ts'
import { Card, EditableMoney } from '../ui.tsx'

const amount = (pence: number) => (pence ? gbpFromPence(pence) : '—')

function Variance({ pence }: { pence: number | null }) {
  if (pence === null) return <>—</>
  return <span className={pence >= 0 ? 'text-green-600' : 'text-red-500'}>{pence >= 0 ? '+' : ''}{gbpFromPence(pence)}</span>
}

export function SpendTable({ year, subtotals }: { year: number; subtotals: DashboardResponse['spend']['subtotals'] }) {
  const setBudget = useSetBudget()
  const line = (label: string, row: SubtotalRow, className: string, budget: React.ReactNode, variance = true) => (
    <tr key={label} className={`border-t hover:bg-gray-50 ${className || 'border-gray-100 text-gray-700'}`}>
      <th scope="row" className="py-2 pl-4 pr-3 text-left font-medium">{label}</th>
      {row.months.map((pence, i) => <td key={MONTHS[i]} className="px-2 text-right">{amount(pence)}</td>)}
      <td className="px-2 text-right font-bold">{gbpFromPence(row.ytdPence)}</td>
      <td className="px-2 text-right">{budget}</td>
      <td className="pl-2 pr-4 text-right font-semibold">{variance && <Variance pence={row.variancePence} />}</td>
    </tr>
  )
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-gray-600">Monthly subtotals — {year}</h2>
      {setBudget.error && <p role="alert" className="text-xs text-red-600">{setBudget.error.message}</p>}
      <Card className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead className="border-b border-gray-100 bg-gray-50 text-gray-400">
            <tr>
              <th className="py-2 pl-4 text-left">Type</th>
              {MONTHS.map((m) => <th key={m} className="px-2 text-right">{m}</th>)}
              <th className="px-2 text-right text-gray-600">To date</th>
              <th className="px-2 text-right">Monthly budget</th>
              <th className="pl-2 pr-4 text-right">Under budget</th>
            </tr>
          </thead>
          <tbody>
            {subtotals.byType.map((row) =>
              line(row.label, row, '', row.monthlyBudgetPence !== null && (
                <EditableMoney
                  pounds={row.monthlyBudgetPence / 100}
                  empty="Set budget"
                  label={`monthly budget for ${row.label}`}
                  onSave={(pounds) => setBudget.mutate({ code: row.code, monthlyBudgetPence: Math.round(pounds * 100) })}
                />
              )),
            )}
            {line('Total', subtotals.total, 'border-t-2 border-gray-300 bg-gray-50 font-bold text-gray-900', amount(subtotals.total.monthlyBudgetPence ?? 0))}
            {subtotals.capital && line(subtotals.capital.label, subtotals.capital, 'border-dashed border-gray-200 text-gray-400', null, false)}
          </tbody>
        </table>
      </Card>
    </section>
  )
}
