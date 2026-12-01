import type { NetWorthYear } from '../../../../shared/api.ts'
import { useSetEnteredTax } from '../../lib/api.ts'
import { gbp } from '../../lib/format.ts'
import { Card, EditableMoney, Percent, Signed } from '../ui.tsx'

export function NetWorthTable({ years }: { years: NetWorthYear[] }) {
  const setTax = useSetEnteredTax()
  const showIncome = years.some((y) => y.income !== 0)
  const row = (label: string, cell: (year: NetWorthYear) => React.ReactNode, className = '') => (
    <tr className={`border-t border-gray-100 ${className}`}>
      <th scope="row" className="py-2 pl-4 pr-3 text-left font-medium text-gray-600">{label}</th>
      {years.map((y) => <td key={y.taxYear} className="px-3 text-right">{cell(y)}</td>)}
    </tr>
  )
  return (
    <>
      {setTax.error && <p role="alert" className="text-xs text-red-600">{setTax.error.message}</p>}
      <Card className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th />
              {years.map((y) => <th key={y.taxYear} className="px-3 py-2 text-right">{y.taxYear}</th>)}
            </tr>
          </thead>
          <tbody>
            {row('Opening balance', (y) => gbp(y.opening))}
            {row('Investment gain or loss', (y) => <Signed pounds={y.gain} />)}
            {showIncome && row('Income', (y) => <Signed pounds={y.income} />)}
            {row('Return', (y) => <Percent value={y.returnPct} />)}
            {row('Net deposits or withdrawals', (y) => <Signed pounds={y.netContributions} />)}
            {row('Tax paid', (y) =>
              // Tax found in bank transactions cannot be typed over.
              y.transactionTax > 0 ? <Signed pounds={-y.transactionTax} /> : (
                <EditableMoney
                  pounds={y.enteredTax}
                  empty="Enter amount"
                  label={`tax paid in ${y.taxYear}`}
                  onSave={(pounds) => setTax.mutate({ taxYear: y.taxYear, amountPence: Math.round(pounds * 100) })}
                />
              ),
            )}
            {row('Net gain or loss in net worth', (y) => <Signed pounds={y.netGainAfterTax} />, 'bg-gray-50 font-semibold')}
            {row('Closing balance', (y) => gbp(y.closing), 'font-medium')}
          </tbody>
        </table>
      </Card>
    </>
  )
}
