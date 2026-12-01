import type { InvestmentsResponse } from '../../../../shared/api.ts'
import { gbp, monthAndYear } from '../../lib/format.ts'
import { Card, Percent, Signed } from '../ui.tsx'

export function Statements({ groups }: { groups: InvestmentsResponse['statements'] }) {
  return groups.map((group) => (
    <section key={group.manager}>
      <h2 className="mb-4 border-b border-gray-200 pb-1 text-base font-semibold text-gray-800">{group.name}</h2>
      {group.accounts.map((account) => (
        <div key={account.accountId} className="mb-6">
          <h3 className="mb-1.5 text-xs font-medium text-gray-500">{account.accountName}</h3>
          <Card className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="py-2 pl-4 text-left">Quarter</th>
                  <th className="px-3 text-right">Opening</th>
                  <th className="px-3 text-right">Closing</th>
                  <th className="px-3 text-right">{group.showsIncome ? 'Capital gain' : 'Return'}</th>
                  {group.showsIncome && <th className="px-3 text-right">Income</th>}
                  <th className="px-3 text-right">Net contributions</th>
                  <th className="pl-3 pr-4 text-right">Time-weighted</th>
                </tr>
              </thead>
              <tbody>
                {account.rows.map((row) => (
                  <tr key={row.quarterEnd} className="border-t border-gray-100">
                    <th scope="row" className="py-2 pl-4 text-left font-normal text-gray-700">{monthAndYear(row.quarterEnd)}</th>
                    <td className="px-3 text-right text-gray-500">{gbp(row.openingValue)}</td>
                    <td className="px-3 text-right font-medium">{gbp(row.closingValue)}</td>
                    <td className="px-3 text-right">
                      <Signed pounds={row.gain} />
                      {row.gainPct !== null && <div className="text-[10px]"><Percent value={row.gainPct} /></div>}
                    </td>
                    {group.showsIncome && <td className="px-3 text-right"><Signed pounds={row.incomeReceived} /></td>}
                    <td className="px-3 text-right"><Signed pounds={row.netContributions} /></td>
                    <td className="pl-3 pr-4 text-right"><Percent value={row.twrPct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ))}
    </section>
  ))
}
