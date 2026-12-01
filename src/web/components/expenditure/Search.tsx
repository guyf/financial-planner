import { useTransactions } from '../../lib/api.ts'
import { Card, Message } from '../ui.tsx'
import type { Lookups } from './lookups.ts'
import { TransactionTable } from './TransactionTable.tsx'

export interface Filters {
  search: string
  review: boolean
  category: string
  month: string
}

/** Matching transactions, from one month or all of them. */
export function SearchResults({ data, filters, account, showTransfers }: {
  data: Lookups
  filters: Filters
  account?: string
  showTransfers: boolean
}) {
  const { data: result, error } = useTransactions({ ...filters, account })
  if (!result) return error ? <Message tone="error">{error.message}</Message> : <Message>Searching…</Message>
  const rows = showTransfers ? result.transactions : result.transactions.filter((t) => !t.isInternalTransfer)
  if (!rows.length) return <Message>Nothing matches.</Message>
  return (
    <Card>
      <p className="px-4 py-2 text-xs text-gray-500">{rows.length} matching{result.truncated ? ', showing the most recent' : ''}</p>
      <TransactionTable data={data} rows={rows} showAccount={!account} showBalance={false} showYear />
    </Card>
  )
}
