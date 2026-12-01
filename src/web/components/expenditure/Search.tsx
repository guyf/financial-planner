import { useTransactions } from '../../lib/api.ts'
import { Card, Message } from '../ui.tsx'
import type { Lookups } from './lookups.ts'
import { TransactionTable } from './TransactionTable.tsx'

/** Matches from every month, for a search or the list of rows to check. */
export function SearchResults({ data, search, review, account }: { data: Lookups; search: string; review: boolean; account?: string }) {
  const { data: result, error } = useTransactions({ search, review, account })
  if (!result) return error ? <Message tone="error">{error.message}</Message> : <Message>Searching…</Message>
  if (!result.transactions.length) return <Message>Nothing matches.</Message>
  return (
    <Card>
      <p className="px-4 py-2 text-xs text-gray-500">{result.transactions.length} matching{result.truncated ? ', showing the most recent' : ''}</p>
      <TransactionTable data={data} rows={result.transactions} showAccount={!account} showBalance={false} />
    </Card>
  )
}
