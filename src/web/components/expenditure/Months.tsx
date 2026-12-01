import { useState } from 'react'
import { useTransactions } from '../../lib/api.ts'
import { gbpFromPence } from '../../lib/format.ts'
import { Card, Message } from '../ui.tsx'
import { monthLabel, type Lookups } from './lookups.ts'
import { TransactionTable } from './TransactionTable.tsx'

function Month({ data, month, account }: { data: Lookups; month: string; account?: string }) {
  const { data: result, error } = useTransactions({ month, account })
  if (!result) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>
  return (
    <>
      <p className="px-4 pb-2 text-xs text-gray-400">
        {result.totals.count} transactions{result.totals.needsReview > 0 && `, ${result.totals.needsReview} to check`}
      </p>
      <TransactionTable data={data} rows={result.transactions} showAccount={!account} showBalance={false} />
    </>
  )
}

/** Months, newest first. A month's transactions are fetched when it is opened. */
export function Months({ data, account }: { data: Lookups; account?: string }) {
  const months = data.months.filter((m) => !account || m.byAccount[account])
  const [open, setOpen] = useState<Set<string>>(() => new Set(months.slice(0, 1).map((m) => m.month)))
  if (!months.length) return <Message>No transactions yet.</Message>
  return (
    <div className="space-y-3">
      {months.map(({ month, byAccount }) => {
        const shown = account ? [[account, byAccount[account] ?? 0] as const] : Object.entries(byAccount)
        const isOpen = open.has(month)
        return (
          <Card key={month}>
            <button type="button" aria-expanded={isOpen} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-gray-50"
              onClick={() => setOpen((current) => { const next = new Set(current); if (!next.delete(month)) next.add(month); return next })}>
              <span className="text-sm font-semibold text-gray-800">{isOpen ? '▾' : '▸'} {monthLabel(month)}</span>
              <span className="flex flex-wrap gap-3 text-xs text-gray-500">
                {!account && shown.map(([label, pence]) => <span key={label}>{data.accountName.get(label)} {gbpFromPence(pence)}</span>)}
                <span className="font-semibold text-gray-700">Paid out {gbpFromPence(shown.reduce((sum, [, pence]) => sum + pence, 0))}</span>
              </span>
            </button>
            {isOpen && <Month data={data} month={month} account={account} />}
          </Card>
        )
      })}
    </div>
  )
}
