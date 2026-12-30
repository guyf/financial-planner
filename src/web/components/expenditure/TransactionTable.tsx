import { useState } from 'react'
import type { TransactionView } from '../../../../shared/api.ts'
import { useSetCategory, useUnsplit } from '../../lib/api.ts'
import { CategoryPicker } from './CategoryPicker.tsx'
import { dateLabel, money, type Lookups } from './lookups.ts'
import { SplitDialog } from './SplitDialog.tsx'

const tag = 'rounded bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500'

export function TransactionTable({ data, rows, showAccount, showBalance, showYear = false }: {
  data: Lookups
  rows: TransactionView[]
  showAccount: boolean
  showBalance: boolean
  /** For lists that run across years. */
  showYear?: boolean
}) {
  const setCategory = useSetCategory()
  const unsplit = useUnsplit()
  const [splitting, setSplitting] = useState<TransactionView | null>(null)
  const head = 'px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400'
  return (
    <div className="overflow-x-auto">
      {setCategory.error && <p role="alert" className="px-4 py-1 text-xs text-red-600">{setCategory.error.message}</p>}
      {unsplit.error && <p role="alert" className="px-4 py-1 text-xs text-red-600">{unsplit.error.message}</p>}
      <table className="w-full">
        <thead className="border-y border-gray-100 bg-gray-50">
          <tr>
            <th className={`${head} pl-4 text-left`}>Date</th>
            <th className={`${head} text-left`}>Description</th>
            <th className={`${head} text-left`}>Category</th>
            <th className={`${head} ${showBalance ? '' : 'pr-4'} text-right`}>Amount</th>
            {showBalance && <th className={`${head} pr-4 text-right`}>Balance</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((tx) => {
            const category = tx.categoryId ? data.category.get(tx.categoryId) : undefined
            const muted = tx.isInternalTransfer
            const name = tx.merchantName || tx.remittanceInfo || '(no description)'
            const choose = (categoryId: string) => setCategory.mutate({ id: tx.id, categoryId })
            const detail = [showAccount && data.accountName.get(tx.accountLabel), tx.merchantName && tx.remittanceInfo].filter(Boolean).join(' · ')
            const date = showYear ? `${dateLabel(tx.bookingDate)} ${tx.bookingDate.slice(0, 4)}` : dateLabel(tx.bookingDate)
            return (
              <tr key={tx.id} className={`border-t border-gray-50 transition-colors ${muted ? 'opacity-50' : tx.needsReview ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-gray-50'}`}>
                <td className="whitespace-nowrap py-2.5 pl-4 pr-2 text-xs text-gray-500">{date}</td>
                <td className="max-w-xs px-2 py-2.5">
                  <div className={`truncate text-sm font-medium ${tx.isSplitParent ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{name}</div>
                  {detail && <div className="truncate text-xs text-gray-400" title={detail}>{detail}</div>}
                  {tx.splitFromId && <div className="mt-0.5 text-[10px] text-indigo-400">↳ split</div>}
                </td>
                <td className="px-2 py-2.5">
                  {tx.isInternalTransfer ? <span className={tag}>Internal transfer</span>
                    : tx.isSplitParent ? (
                      <div className="flex items-center gap-2">
                        <span className={tag}>Split</span>
                        <button type="button" aria-label={`Unsplit ${name} on ${date}`} disabled={unsplit.isPending}
                          onClick={() => {
                            if (window.confirm(`Unsplit "${name}" (${money(tx.amountPence)})? Its parts and their categories will be deleted, and the original will count as spending again. This cannot be undone.`)) {
                              unsplit.mutate(tx.id)
                            }
                          }}
                          className="ml-auto rounded border border-gray-300 px-1.5 py-0.5 text-[10px] text-gray-600 hover:border-red-300 hover:text-red-600">Unsplit</button>
                      </div>
                    )
                    : (
                      <div className="flex items-center gap-2">
                        <CategoryPicker data={data} current={category} suggestions={tx.needsReview ? tx.suggestions : []} isCredit={tx.amountPence > 0}
                          label={`Category for ${name} on ${date}: ${category?.label ?? 'none'}`} onSelect={choose} />
                        {tx.needsReview && category && (
                          <button type="button" disabled={setCategory.isPending} onClick={() => choose(category.id)}
                            className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 hover:bg-amber-100">Confirm</button>
                        )}
                        {tx.categoryConfirmed && <span className="text-[10px] text-green-500" title="Confirmed">✓</span>}
                        {tx.amountPence < 0 && !tx.splitFromId && (
                          <button type="button" aria-label={`Split ${name} on ${date}`} onClick={() => setSplitting(tx)}
                            className="ml-auto rounded border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-400 hover:border-indigo-300 hover:text-indigo-500">Split</button>
                        )}
                      </div>
                    )}
                </td>
                <td className={`whitespace-nowrap py-2.5 pl-2 text-right text-sm font-medium tabular-nums ${showBalance ? 'pr-2' : 'pr-4'} ${tx.isSplitParent ? 'text-gray-400 line-through' : tx.amountPence < 0 ? 'text-gray-800' : 'text-green-600'}`}>
                  {tx.amountPence > 0 ? '+' : ''}{money(tx.amountPence)}
                </td>
                {showBalance && <td className="whitespace-nowrap py-2.5 pl-2 pr-4 text-right text-sm tabular-nums text-gray-500">{tx.balancePence === null ? '' : money(tx.balancePence)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {splitting && <SplitDialog data={data} tx={splitting} onClose={() => setSplitting(null)} />}
    </div>
  )
}
