import { useEffect, useState } from 'react'
import type { TransactionsResponse } from '../../../../shared/api.ts'
import { useTransactions } from '../../lib/api.ts'
import { gbpFromPence } from '../../lib/format.ts'
import { Message } from '../ui.tsx'
import { monthLabel, type Lookups } from './lookups.ts'
import { TransactionTable } from './TransactionTable.tsx'

function Month({ data, month, account, open, onToggle, showTransfers }: {
  data: Lookups
  month: Lookups['months'][number]
  account?: string
  open: boolean
  onToggle: () => void
  showTransfers: boolean
}) {
  const [result, setResult] = useState<TransactionsResponse | null>(null)
  const paid = account ? (month.byAccount[account] ?? 0) : Object.values(month.byAccount).reduce((sum, pence) => sum + pence, 0)
  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition-colors hover:bg-gray-50">
        <span className="flex items-center gap-3">
          <svg aria-hidden="true" className={`h-4 w-4 text-gray-400 transition-transform ${open ? '' : '-rotate-90'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
          <span className="font-semibold text-gray-800">{monthLabel(month.month)}</span>
          {open && result && <span className="text-xs text-gray-400">{result.totals.count} transactions</span>}
          {open && result && result.totals.needsReview > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">{result.totals.needsReview} to review</span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-4 text-sm">
          {!account && Object.entries(month.byAccount).map(([label, pence]) => (
            <span key={label} className="hidden text-gray-500 sm:inline">
              <span className="mr-1 text-xs text-gray-400">{data.accountName.get(label)}</span>{gbpFromPence(pence)}
            </span>
          ))}
          <span className="font-bold text-gray-900">{gbpFromPence(paid)}</span>
        </span>
      </button>
      {open && <MonthRows data={data} month={month.month} account={account} showTransfers={showTransfers} onLoaded={setResult} />}
    </div>
  )
}

function MonthRows({ data, month, account, showTransfers, onLoaded }: {
  data: Lookups
  month: string
  account?: string
  showTransfers: boolean
  onLoaded: (result: TransactionsResponse) => void
}) {
  const { data: result, error } = useTransactions({ month, account })
  // Hands the figures up to the month's heading.
  useEffect(() => {
    if (result) onLoaded(result)
  }, [result, onLoaded])
  if (!result) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>
  const rows = showTransfers ? result.transactions : result.transactions.filter((t) => !t.isInternalTransfer)
  return <TransactionTable data={data} rows={rows} showAccount={!account} showBalance={false} />
}

/** Months, newest first. A month's transactions are fetched when it is opened. */
export function Months({ data, account, only, showTransfers }: {
  data: Lookups
  account?: string
  /** Show just this month. */
  only?: string
  showTransfers: boolean
}) {
  const months = data.months.filter((m) => (!account || m.byAccount[account]) && (!only || m.month === only))
  const [open, setOpen] = useState<Set<string>>(() => new Set(months.slice(0, 1).map((m) => m.month)))
  if (!months.length) return <Message>No transactions yet.</Message>
  return (
    <div className="space-y-6">
      {months.map((month) => (
        <Month key={month.month} data={data} month={month} account={account} showTransfers={showTransfers}
          open={only !== undefined || open.has(month.month)}
          onToggle={() => setOpen((current) => { const next = new Set(current); if (!next.delete(month.month)) next.add(month.month); return next })} />
      ))}
    </div>
  )
}
