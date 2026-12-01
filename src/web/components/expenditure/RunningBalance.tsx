import { useSetOpeningBalance, useTransactions } from '../../lib/api.ts'
import { Card, EditableMoney, Message } from '../ui.tsx'
import { money, type Lookups } from './lookups.ts'
import { TransactionTable } from './TransactionTable.tsx'

/** An account's whole history, oldest first, with the balance after each bank row. */
export function RunningBalance({ data, account }: { data: Lookups; account: Lookups['accounts'][number] }) {
  const { data: result, error } = useTransactions({ account: account.label })
  const setOpening = useSetOpeningBalance()
  if (!result) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>
  const oldestFirst = [...result.transactions].reverse()
  const closing = result.transactions.find((t) => t.balancePence !== null)?.balancePence
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 px-4 py-3 text-xs text-gray-600">
        <span>Opening balance <EditableMoney allowNegative pounds={(account.openingBalancePence ?? 0) / 100} empty={money(0)} label={`opening balance for ${account.name}`}
          onSave={(pounds) => setOpening.mutate({ label: account.label, pence: Math.round(pounds * 100) })} /></span>
        <span className="font-semibold text-gray-800">Balance now {money(closing ?? account.openingBalancePence ?? 0)}</span>
        {setOpening.error && <span role="alert" className="text-red-600">{setOpening.error.message}</span>}
        {result.truncated && <span className="text-amber-700">Only the most recent transactions are shown.</span>}
      </div>
      <TransactionTable data={data} rows={oldestFirst} showAccount={false} showBalance />
    </Card>
  )
}
