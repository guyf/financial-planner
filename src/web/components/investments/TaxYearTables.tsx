import type { TaxYearSummary } from '../../../../shared/api.ts'
import { gbp } from '../../lib/format.ts'
import { Card, Percent, Signed } from '../ui.tsx'

export function TaxYearTables({ years, managerNames }: { years: TaxYearSummary[]; managerNames: Record<string, string> }) {
  return years.map(({ taxYear, accounts, totals }) => {
    const showIncome = accounts.some((a) => a.income !== 0)
    return (
      <section key={taxYear}>
        <h2 className="mb-3 text-base font-semibold text-gray-800">{taxYear} tax year</h2>
        <Card className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-gray-50 text-gray-500">
              <tr>
                <th className="py-2 pl-4 text-left">Account</th>
                <th className="px-3 text-right">Opening</th>
                <th className="px-3 text-right">Closing</th>
                <th className="px-3 text-right">Gain or return</th>
                {showIncome && <th className="px-3 text-right">Income</th>}
                <th className="px-3 text-right">Net contributions</th>
                <th className="pl-3 pr-4 text-right">Return</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a, i) => (
                <tr key={a.accountId} className={i > 0 && accounts[i - 1]!.manager !== a.manager ? 'border-t-2 border-gray-200' : 'border-t border-gray-100'}>
                  <th scope="row" className="py-2 pl-4 pr-3 text-left font-medium text-gray-700">
                    {a.accountName} <span className="ml-1 text-[10px] font-normal text-gray-400">{managerNames[a.manager] ?? a.manager}</span>
                  </th>
                  <td className="px-3 text-right text-gray-500">{gbp(a.opening)}</td>
                  <td className="px-3 text-right font-medium">{gbp(a.closing)}</td>
                  <td className="px-3 text-right"><Signed pounds={a.gain} /></td>
                  {showIncome && <td className="px-3 text-right"><Signed pounds={a.income} /></td>}
                  <td className="px-3 text-right"><Signed pounds={a.netContributions} /></td>
                  <td className="pl-3 pr-4 text-right"><Percent value={a.twrPct} /></td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold">
                <th scope="row" className="py-2 pl-4 text-left">Total</th>
                <td className="px-3 text-right text-gray-500">{gbp(totals.opening)}</td>
                <td className="px-3 text-right">{gbp(totals.closing)}</td>
                <td className="px-3 text-right"><Signed pounds={totals.gain} /></td>
                {showIncome && <td className="px-3 text-right"><Signed pounds={totals.income} /></td>}
                <td className="px-3 text-right"><Signed pounds={totals.netContributions} /></td>
                <td className="pl-3 pr-4 text-right"><Percent value={totals.returnPct} /></td>
              </tr>
            </tbody>
          </table>
        </Card>
      </section>
    )
  })
}
